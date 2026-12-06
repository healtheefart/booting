import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';

import { ClipCaption } from '@/components/clip-caption';
import { AppText } from '@/components/ui';
import type { ChallengeField } from '@/src/features/challenges';
import { getSupabase } from '@/src/lib/supabase';
import { cameraColors, space } from '@/src/lib/theme';

import { captionParts, fitRect, formatOverlay } from './caption';
import { createPlayerQueue } from './player-queue';
import { resignPath } from './queries';
import { createSlotTracker } from './slot-tracker';
import { reelStrings } from './strings';
import type { ReelClip, Step } from './types';

// 하루 영상 이어보기. 다시 보기는 화면의 [다시 보기] 버튼이 이 컴포넌트를 새로 그려서 한다(REEL-R3, R4, R10, R11, R13). 플레이어 A·B를 번갈아 쓴다.
// 하나가 i번째를 재생하는 동안 다른 하나가 다음 재생 가능한 클립을 미리 불러 둔다.
// 순서·건너뛰기 판단은 순수 모듈(createPlayerQueue, createSlotTracker)이 하고, 이 파일은 플레이어에 이어 붙이기만 한다.
// 두 VideoView를 항상 그려 두고 투명도로 바꿔서 클립 사이 깜빡임을 없앤다. 플레이어는 `useVideoPlayer`가 화면을 떠날 때 해제한다.
// 재생 중 클립의 글자판(시각·메모·입력값, REEL-R4)을 영상이 놓인 사각형 위에 겹친다. 합칠 때 새기는 것(M7-T5)과 같은 부품·같은 비율이다.

type Props = {
  clips: ReelClip[];
  fields: ChallengeField[];
  /** video_path → 서명 URL(3600초) */
  urls: Record<string, string>;
  /** 이 기록부터 재생한다(멤버별 하루 목록의 크게 보기, REEL-R16). 없으면 처음부터 */
  startId?: string | null;
  /** 지금 보이는 클립이 바뀔 때(하루 영상 [답장]이 그 기록에 답장한다, CHAT-R19) */
  onClipChange?: (recordId: string) => void;
};

export function ReelPlayer({ clips, fields, urls, startId = null, onClipChange }: Props) {
  const playerA = useVideoPlayer(null);
  const playerB = useVideoPlayer(null);
  const [step, setStep] = useState<Step | null>(null);
  const [activeSlot, setActiveSlot] = useState(0);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const players = [playerA, playerB];
    const queueRef = { current: createPlayerQueue(clips, startId) };
    const tracker = createSlotTracker();
    const currentUrls: Record<string, string> = { ...urls };
    const loading: Promise<void>[] = [Promise.resolve(), Promise.resolve()];
    let active = 0;
    let current: Step = { kind: 'done' };
    let timer: ReturnType<typeof setTimeout> | null = null;
    let alive = true;

    const urlOf = (index: number): string | null => {
      const path = clips[index]?.video_path;
      return (path ? currentUrls[path] : null) ?? null;
    };

    /** 그 칸에 클립을 불러 둔다. 이미 불러 두었으면 그대로 둔다. URL이 없으면 false. 불러오기 실패는 오류 경로로 보낸다. */
    const ensureLoaded = (slot: number, index: number): boolean => {
      if (!tracker.needsLoad(slot, index)) return true;
      const url = urlOf(index);
      if (url === null) return false;
      tracker.markLoaded(slot, index);
      const player = players[slot];
      if (player) {
        loading[slot] = player.replaceAsync({ uri: url }).catch(() => {
          if (alive && tracker.isLoaded(slot, index)) void onPlayError(slot);
        });
      }
      return true;
    };

    const play = (slot: number, index: number) => {
      const player = players[slot];
      if (!player) return;
      void loading[slot]?.then(() => {
        // 그 사이 칸이 바뀌었거나 불러오기에 실패해 비워졌으면 재생하지 않는다.
        if (!alive || active !== slot || !tracker.isLoaded(slot, index)) return;
        player.currentTime = 0;
        player.play();
      });
    };

    const apply = (next: Step): void => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
      current = next;
      setStep(next);
      if (next.kind === 'done') {
        players.forEach((p) => p.pause());
        return;
      }
      if (next.kind === 'notice') {
        players.forEach((p) => p.pause());
        timer = setTimeout(() => apply(queueRef.current.onEnded()), next.ms);
        return;
      }
      // 미리 불러 둔 칸이 있으면 그 칸으로 바꾸고, 없으면 방금 끝난 칸을 다시 쓴다.
      const preloaded = tracker.slotOf(next.index);
      const slot = preloaded >= 0 ? preloaded : active;
      players[1 - slot]?.pause();
      active = slot;
      setActiveSlot(slot);
      const wasLoaded = !tracker.needsLoad(slot, next.index);
      if (!ensureLoaded(slot, next.index)) {
        apply(queueRef.current.onError());
        return;
      }
      play(slot, next.index);
      // 미리 불러 두는 동안 이미 실패한 칸이면 바로 오류 경로(재발급 1회 → 건너뛰기)로 보낸다.
      if (wasLoaded && players[slot]?.status === 'error') void onPlayError(slot);
      if (next.preloadIndex !== null) ensureLoaded(1 - slot, next.preloadIndex);
    };

    const onPlayError = async (slot: number): Promise<void> => {
      const index = current.kind === 'play' ? current.index : null;
      const action = tracker.onError(slot, active, index);
      if (action === 'ignore' || index === null) return;
      const path = clips[index]?.video_path;
      if (action === 'resign' && path) {
        // 서명 URL이 만료됐을 수 있다(403). 이 클립의 URL을 다시 받아 한 번만 다시 시도한다.
        const url = await resignPath(getSupabase(), path).catch(() => null);
        tracker.endResign();
        if (!alive || current.kind !== 'play' || current.index !== index) return;
        if (url !== null) {
          currentUrls[path] = url;
          tracker.clear(slot);
          ensureLoaded(slot, index);
          play(slot, index);
          return;
        }
      }
      tracker.endResign();
      apply(queueRef.current.onError());
    };

    const subs = players.flatMap((player, slot) => [
      player.addListener('playToEnd', () => {
        if (slot === active && current.kind === 'play') apply(queueRef.current.onEnded());
      }),
      player.addListener('statusChange', ({ status }) => {
        if (status !== 'error') return;
        // 활성 칸의 오류는 지금 클립이 그 칸에 불러진 경우만 지금 클립 탓이다. 늦게 온 이전 클립의 오류는 무시한다(REEL-R10).
        if (slot === active && !(current.kind === 'play' && tracker.isLoaded(slot, current.index))) return;
        void onPlayError(slot);
      }),
    ]);

    apply(queueRef.current.current());

    return () => {
      alive = false;
      if (timer !== null) clearTimeout(timer);
      subs.forEach((s) => s.remove());
    };
  }, [clips, urls, startId, playerA, playerB]);

  const clip = step === null || step.kind === 'done' ? undefined : clips[step.index];
  const clipId = clip?.record_id;
  useEffect(() => {
    if (clipId) onClipChange?.(clipId);
    // 클립이 바뀔 때만 알린다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clipId]);
  const playing = step?.kind === 'play' && clip ? clip : null;
  const position = step?.kind === 'play' ? reelStrings.playerLabel(step.index + 1, clips.length) : '';
  const rect = fitRect(size.width, size.height);
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSize({ width, height });
  };

  return (
    <View style={styles.root} onLayout={onLayout}>
      <VideoView
        player={playerA}
        nativeControls={false}
        contentFit="contain"
        surfaceType="textureView"
        style={[StyleSheet.absoluteFill, { opacity: activeSlot === 0 && step?.kind === 'play' ? 1 : 0 }]}
      />
      <VideoView
        player={playerB}
        nativeControls={false}
        contentFit="contain"
        surfaceType="textureView"
        style={[StyleSheet.absoluteFill, { opacity: activeSlot === 1 && step?.kind === 'play' ? 1 : 0 }]}
      />
      {playing ? (
        // 글자판 칸 하나만 읽는다. 메모는 레이블에 함께 들어간다.
        <View
          style={{ position: 'absolute', left: rect.x, top: rect.y, width: rect.width, height: rect.height }}
          pointerEvents="none"
          accessible
          accessibilityLabel={reelStrings.overlayLabel(
            position,
            formatOverlay(playing, fields),
            playing.memo ? playing.memo : null,
          )}
        >
          <ClipCaption parts={captionParts(playing, fields)} width={rect.width} height={rect.height} />
        </View>
      ) : null}
      {step?.kind === 'notice' ? (
        <View style={styles.center} accessibilityRole="alert" accessibilityLiveRegion="polite">
          <AppText variant="heading" weight="bold" color={cameraColors.onCamera}>
            {reelStrings.noticeLabel(step.message)}
          </AppText>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: cameraColors.stage },
  center: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.xl,
  },
});
