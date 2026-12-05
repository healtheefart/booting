import { useVideoPlayer, VideoView } from 'expo-video';
import { useCallback, useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { FlatList, Image, Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';

import { useFocusEffect } from 'expo-router';

import { ClipCaption } from '@/components/clip-caption';
import { Icon } from '@/components/icon';
import { MessageView } from '@/components/state';
import { AppText, useReduceMotion } from '@/components/ui';
import { IconTitle } from '@/src/features/challenges';
import { cameraColors, lightColors, radius, space, touch } from '@/src/lib/theme';

import { captionParts, fitRect, formatOverlay } from '../caption';
import type { Step } from '../types';
import { createCellController, setMuted } from './cell-controller';
import { useCellUrls, useMemberDays } from './hooks';
import { playbackPlan, toggleSound } from './playback';
import { dayNav, stepDay, toReelClips, type MemberClip, type MemberDay, type MemberDayScope } from './queries';
import { memberDayStrings as s } from './strings';

// 멤버별 하루 목록(REEL-R14 챌린지, R15 그룹, R16 공통). 챌린지 상세·그룹 화면이 머리말(header)을 넘겨 이 목록 하나로 스크롤한다.
// - 사람 칸은 member_day_clips 행에서만 만든다(차단·숨김은 DB가 거름). 칸 제목은 기본 제목만 쓴다(개인 제목 없음).
// - 재생 규칙은 playback.ts, 칸 이어보기는 cell-controller.ts. 재생기는 재생 중인 칸에만 만들고, 아니면 내려놓는다.
// - 서명 URL은 화면에 보이는 칸만 받는다. 저장·공유는 이 목록에 없다(그룹 목록 REEL-R15, 챌린지 목록은 크게 보기 화면에서).

export type OpenReelTarget = { challengeId: string; userId: string; day: string; recordId: string };

type ListProps = {
  scope: MemberDayScope;
  /** 오늘(day_key) */
  today: string;
  /** 가장 앞 날: 챌린지 시작일 또는 그룹을 만든 날 */
  minDay: string;
  onOpenReel: (target: OpenReelTarget) => void;
  header?: ReactElement;
  footer?: ReactElement;
  /** 칸 아래 지금 클립의 리액션(SOC-R1). 화면이 social의 ReactionBar를 넘긴다(reel이 social을 가져오지 않게). */
  renderReactions?: (recordId: string) => ReactNode;
  /** [답장] 자리(CHAT-R19, Task 10이 연결한다). 없으면 그리지 않는다. */
  renderReply?: (recordId: string) => ReactNode;
};

/** FlatList onViewableItemsChanged 항목 중 쓰는 칸만 */
type ViewToken = { key: string; isViewable: boolean };
type ViewInfo = { viewableItems: ViewToken[] };

/** 손을 뗀 뒤 관성 스크롤이 시작되기를 기다리는 시간 */
const SETTLE_MS = 250;
const URL_REFRESH_MS = 50 * 60 * 1000;

const VISIBLE = { itemVisiblePercentThreshold: 1 };
const FULLY = { itemVisiblePercentThreshold: 100 };

export function MemberDayList({
  scope,
  today,
  minDay,
  onOpenReel,
  header,
  footer,
  renderReactions,
  renderReply,
}: ListProps) {
  const [day, setDay] = useState(today);
  const [visibleIds, setVisibleIds] = useState<string[]>([]);
  const [fullyVisibleIds, setFullyVisibleIds] = useState<string[]>([]);
  const [scrolling, setScrolling] = useState(false);
  const [tapped, setTapped] = useState<string[]>([]);
  const [soundId, setSoundId] = useState<string | null>(null);
  const reduceMotion = useReduceMotion();
  const query = useMemberDays(scope, day);
  // FlatList는 이 콜백이 바뀌는 것을 허락하지 않아 처음 만든 것을 그대로 쓴다.
  const [pairs] = useState(() => [
    {
      viewabilityConfig: VISIBLE,
      onViewableItemsChanged: (info: ViewInfo) => {
        const next = ids(info.viewableItems);
        setVisibleIds(next);
        // 화면 밖으로 나간 칸의 소리 선택·누름은 지운다(다시 돌아와도 소리가 되살아나지 않게).
        setSoundId((cur) => (cur !== null && next.includes(cur) ? cur : null));
        setTapped((t) => t.filter((id) => next.includes(id)));
      },
    },
    {
      viewabilityConfig: FULLY,
      onViewableItemsChanged: (info: ViewInfo) => setFullyVisibleIds(ids(info.viewableItems)),
    },
  ]);

  // 기록·삭제·신고 뒤 이 화면으로 돌아오면 다시 읽는다(처음 열 때는 쿼리가 이미 읽음).
  const firstFocus = useRef(true);
  const refetch = query.refetch;
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      void refetch();
    }, [refetch]),
  );
  // 손을 뗀 뒤 관성 스크롤이 오지 않으면 잠시 뒤 멈춤으로 본다.
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearSettle = () => {
    if (settleTimer.current !== null) clearTimeout(settleTimer.current);
    settleTimer.current = null;
  };
  useEffect(() => clearSettle, []);

  const plan = playbackPlan({ visibleIds, fullyVisibleIds, scrolling, reduceMotion, tapped, soundId });
  const bounds = { today, min: minDay };
  const nav = dayNav(day, bounds);
  const changeDay = (delta: 1 | -1) => {
    setDay((d) => stepDay(d, delta, bounds));
    setTapped([]);
    setSoundId(null);
  };

  const days = query.data ?? [];
  const nobody = query.isSuccess && days.every((d) => d.clips.length === 0);
  const data = nobody ? [] : days;

  const head = (
    <View>
      {header}
      <DayNav
        title={s.dayTitle(day, today)}
        canPrev={nav.canPrev}
        canNext={nav.canNext}
        onPrev={() => changeDay(-1)}
        onNext={() => changeDay(1)}
      />
    </View>
  );

  const empty = query.isPending ? (
    <AppText variant="body" color={lightColors.textMuted} style={styles.pad}>
      {s.loading}
    </AppText>
  ) : query.isError ? (
    <MessageView
      title={s.loadFailed}
      actionLabel={s.retry}
      actionA11y={s.retryLabel}
      onAction={() => void query.refetch()}
    />
  ) : (
    <AppText variant="body" color={lightColors.textMuted} style={styles.pad}>
      {s.emptyDay}
    </AppText>
  );

  const onEndDrag = () => {
    clearSettle();
    settleTimer.current = setTimeout(() => setScrolling(false), SETTLE_MS);
  };

  return (
    <FlatList
      data={data}
      keyExtractor={(d) => d.userId}
      ListHeaderComponent={head}
      ListFooterComponent={footer}
      ListEmptyComponent={empty}
      contentContainerStyle={styles.list}
      keyboardShouldPersistTaps="handled"
      viewabilityConfigCallbackPairs={pairs}
      onScrollBeginDrag={() => {
        clearSettle();
        setScrolling(true);
      }}
      onScrollEndDrag={onEndDrag}
      onMomentumScrollBegin={() => {
        clearSettle();
        setScrolling(true);
      }}
      onMomentumScrollEnd={() => {
        clearSettle();
        setScrolling(false);
      }}
      renderItem={({ item }) => (
        <MemberDayCell
          // 날짜가 바뀌면 칸을 새로 그려 지금 클립 순서를 처음으로 되돌린다.
          key={day}
          day={item}
          dayKey={day}
          visible={plan.playing.includes(item.userId) || visibleIds.includes(item.userId)}
          playing={plan.playing.includes(item.userId)}
          sound={plan.soundId === item.userId}
          showChallenge={scope.challengeId === null}
          onTap={() => setTapped((t) => [...t.filter((id) => id !== item.userId), item.userId])}
          onToggleSound={() => {
            setSoundId((cur) => toggleSound(cur, item.userId));
            // 재생 중이 아닌 칸의 소리를 켜면 그 칸도 재생한다.
            setTapped((t) => (t.includes(item.userId) ? t : [...t, item.userId]));
          }}
          onOpenReel={onOpenReel}
          renderReactions={renderReactions}
          renderReply={renderReply}
        />
      )}
    />
  );
}

const ids = (items: ViewToken[]) => items.filter((v) => v.isViewable).map((v) => v.key);

function DayNav(props: { title: string; canPrev: boolean; canNext: boolean; onPrev: () => void; onNext: () => void }) {
  return (
    <View style={styles.dayNav}>
      <ArrowButton icon="back" label={s.prevDayLabel} enabled={props.canPrev} onPress={props.onPrev} />
      <AppText variant="heading" accessibilityRole="header">
        {props.title}
      </AppText>
      <ArrowButton icon="forward" label={s.nextDayLabel} enabled={props.canNext} onPress={props.onNext} />
    </View>
  );
}

function ArrowButton(props: { icon: 'back' | 'forward'; label: string; enabled: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.label}
      accessibilityState={{ disabled: !props.enabled }}
      disabled={!props.enabled}
      onPress={props.onPress}
      style={styles.iconButton}
    >
      <Icon name={props.icon} color={props.enabled ? lightColors.text : lightColors.border} />
    </Pressable>
  );
}

export type CellProps = {
  day: MemberDay;
  dayKey: string;
  /** 화면에 보이는 칸이면 서명 URL을 받는다 */
  visible: boolean;
  playing: boolean;
  sound: boolean;
  /** 그룹 목록이면 클립의 챌린지 아이콘·기본 제목을 보인다(REEL-R15) */
  showChallenge: boolean;
  onTap: () => void;
  onToggleSound: () => void;
  onOpenReel: (target: OpenReelTarget) => void;
  renderReactions?: (recordId: string) => ReactNode;
  renderReply?: (recordId: string) => ReactNode;
};

export function MemberDayCell(props: CellProps) {
  const { day } = props;
  const [index, setIndex] = useState(0);
  const urls = useCellUrls(day.clips, props.visible);

  if (day.clips.length === 0) {
    return (
      <View style={styles.cell}>
        <AppText variant="label">{`${day.name} · ${s.noRecordYet}`}</AppText>
      </View>
    );
  }

  const clip: MemberClip = day.clips[Math.min(index, day.clips.length - 1)] ?? (day.clips[0] as MemberClip);
  const thumb = clip.thumbPath ? urls.data?.[clip.thumbPath] : undefined;
  const ready = props.playing && urls.data !== undefined;
  // 칸이 오래 보이면 서명 URL(1시간)이 만료된다. 받은 지 50분이 지났으면 다시 받는다(REEL-R13).
  const onLoadError = () => {
    if (Date.now() - urls.dataUpdatedAt > URL_REFRESH_MS) void urls.refetch();
  };

  return (
    <View style={styles.cell}>
      <AppText variant="label">{day.name}</AppText>
      <View style={styles.stage}>
        {ready ? (
          <CellVideo
            day={day}
            urls={urls.data ?? {}}
            muted={!props.sound}
            startId={clip.recordId}
            onIndex={setIndex}
            onLoadError={onLoadError}
          />
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={s.playLabel(day.name)}
            onPress={props.onTap}
            style={StyleSheet.absoluteFill}
          >
            {thumb ? <Image source={{ uri: thumb }} style={StyleSheet.absoluteFill} resizeMode="contain" /> : null}
          </Pressable>
        )}
        <View style={styles.cellIcons}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={props.sound ? s.soundOffLabel : s.soundOnLabel}
            onPress={props.onToggleSound}
            style={[styles.iconButton, styles.onVideo]}
          >
            <Icon name={props.sound ? 'soundOn' : 'soundOff'} color={cameraColors.onCamera} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={s.expandLabel}
            onPress={() =>
              props.onOpenReel({
                challengeId: clip.challengeId,
                userId: day.userId,
                day: props.dayKey,
                recordId: clip.recordId,
              })
            }
            style={[styles.iconButton, styles.onVideo]}
          >
            <Icon name="expand" color={cameraColors.onCamera} />
          </Pressable>
        </View>
      </View>
      {props.showChallenge ? (
        <AppText variant="caption" color={lightColors.textMuted}>
          <IconTitle icon={clip.challengeIcon} title={clip.challengeTitle} />
        </AppText>
      ) : null}
      {/* 리액션은 화면에 보이는 칸만 읽는다 */}
      {props.visible && props.renderReactions ? props.renderReactions(clip.recordId) : null}
      {props.renderReply ? props.renderReply(clip.recordId) : null}
    </View>
  );
}

/** 재생 중인 칸의 영상. 이 부품이 사라지면 재생기도 내려놓는다(REEL-R16). */
function CellVideo({
  day,
  urls,
  muted,
  startId,
  onIndex,
  onLoadError,
}: {
  day: MemberDay;
  urls: Record<string, string>;
  muted: boolean;
  startId: string;
  onIndex: (i: number) => void;
  onLoadError: () => void;
}) {
  const player = useVideoPlayer(null);
  // 시작 클립은 이 칸이 재생을 시작할 때 한 번만 정한다(재생 중 바뀌는 지금 클립으로 다시 시작하지 않게).
  const [start] = useState(startId);
  const loadErrorRef = useRef(onLoadError);
  useEffect(() => {
    loadErrorRef.current = onLoadError;
  });
  const [step, setStep] = useState<Step | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const clips = day.clips;

  useEffect(() => {
    setMuted(player, muted);
  }, [player, muted]);

  useEffect(() => {
    const ctrl = createCellController({
      clips: toReelClips(clips),
      urls,
      player,
      startId: start,
      onLoadError: () => loadErrorRef.current(),
      onStep: (next) => {
        setStep(next);
        if (next.kind !== 'done') onIndex(next.index);
      },
    });
    const subs = [
      player.addListener('playToEnd', () => ctrl.onEnded()),
      player.addListener('statusChange', ({ status }) => {
        if (status === 'error') ctrl.onError();
      }),
    ];
    ctrl.start();
    return () => {
      ctrl.stop();
      subs.forEach((sub) => sub.remove());
    };
  }, [clips, urls, player, start, onIndex]);

  const playing = step?.kind === 'play' ? clips[step.index] : undefined;
  const rect = fitRect(size.width, size.height);
  const onLayout = (e: LayoutChangeEvent) =>
    setSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height });
  const reel = playing ? toReelClips([playing])[0] : undefined;

  return (
    <View style={StyleSheet.absoluteFill} onLayout={onLayout}>
      <VideoView
        player={player}
        nativeControls={false}
        contentFit="contain"
        surfaceType="textureView"
        style={[StyleSheet.absoluteFill, { opacity: step?.kind === 'play' ? 1 : 0 }]}
      />
      {playing && reel && step?.kind === 'play' ? (
        <View
          style={{ position: 'absolute', left: rect.x, top: rect.y, width: rect.width, height: rect.height }}
          pointerEvents="none"
          accessible
          accessibilityLabel={s.clipLabel(
            day.name,
            step.index + 1,
            clips.length,
            formatOverlay(reel, playing.fields),
            playing.memo,
          )}
        >
          <ClipCaption parts={captionParts(reel, playing.fields)} width={rect.width} height={rect.height} />
        </View>
      ) : null}
      {step?.kind === 'notice' ? (
        <View style={styles.center} accessibilityRole="alert" accessibilityLiveRegion="polite">
          <AppText variant="label" weight="bold" color={cameraColors.onCamera}>
            {step.message === '보관 기간이 지난 영상' ? s.expiredNotice : s.failedNotice}
          </AppText>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { paddingBottom: space.xl, gap: space.lg },
  pad: { paddingHorizontal: space.screen, paddingVertical: space.md },
  dayNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.screen,
    paddingTop: space.md,
  },
  cell: { paddingHorizontal: space.screen, gap: space.sm },
  stage: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: cameraColors.stage,
  },
  cellIcons: { position: 'absolute', top: space.xs, right: space.xs, flexDirection: 'row', gap: space.xs },
  iconButton: {
    minWidth: touch.min,
    minHeight: touch.min,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
  },
  // 밝은 영상 위에서도 흰 아이콘이 보이게 어둠막을 깐다.
  onVideo: { backgroundColor: cameraColors.scrim },
  center: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.md,
  },
});
