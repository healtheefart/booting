import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BackButton } from '@/components/back-button';
import { MessageView, SkeletonList } from '@/components/state';
import { AppButton, AppText } from '@/components/ui';
import { useSession } from '@/src/features/auth';
import { chatStrings, openReplyToChallengeRecord } from '@/src/features/chat';
import { recordStrings, useDeleteRecord } from '@/src/features/records';
import {
  canShareReel,
  getMergeRunner,
  hasReelEntry,
  isDayKey,
  ReelPlayer,
  reelStrings,
  startReelMerge,
  useReel,
  useReelTitle,
  type ReelClip,
} from '@/src/features/reel';
import { ContentActionsSheet, reportStrings, SocialSection } from '@/src/features/social';
import { formatWhen } from '@/src/lib/day-key';
import { lightColors, radius, space } from '@/src/lib/theme';

// 하루 영상 플레이어(REEL-R1~R4, R9~R11). 깊이 3(탭 → 챌린지 상세 → 하루 영상).
// 볼 수 있는 기록이 없으면 안내만 보여 준다(진입점은 기록이 있는 날에만 나온다, REEL-R9).
// 내 하루 영상이면 "기록 삭제"로 그날 내 기록을 골라 지울 수 있다(REC-R12). 본인 기록만 서버가 지운다.
// 남의 하루 영상이면 [신고]로 그날 클립(record) 전부를 한꺼번에 신고한다(SOC-R5). 신고하면 내 화면에서 통째로 숨는다.
// [답장]은 지금 보이는 클립에 답장한다: 그 챌린지 그룹의 채팅을 열고 기록을 붙인다(CHAT-R19).
export default function ReelScreen() {
  const s = reelStrings;
  // start: 멤버별 하루 목록의 크게 보기로 열면 그 기록부터 재생한다(REEL-R16). 다시 보기는 처음부터.
  const {
    id,
    userId,
    day,
    start: startId,
  } = useLocalSearchParams<{ id: string; userId: string; day: string; start?: string }>();
  const router = useRouter();
  const { session } = useSession();
  const query = useReel(id, userId, day, session?.userId ?? null);
  const titleQuery = useReelTitle(id, userId, day, session?.userId ?? null);
  const isMine = session?.userId === userId;
  // 다시 보기는 플레이어를 새로 그려 처음부터 재생한다.
  const [replayCount, setReplayCount] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  // 신고할 클립 id(신고 시트를 연 때의 그날 클립 전부)
  const [reportIds, setReportIds] = useState<string[] | null>(null);
  // 지금 보이는 클립(처음은 start 또는 첫 클립)
  const [currentId, setCurrentId] = useState<string | null>(startId ?? null);
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));

  const back = (
    <View style={styles.header}>
      <BackButton accessibilityLabel={s.backLabel} onPress={goBack} />
    </View>
  );

  let body;
  if (!isDayKey(day)) {
    body = <MessageView title={s.badDay} />;
  } else if (query.isPending) {
    body = <SkeletonList rows={3} label={s.loading} />;
  } else if (query.isError) {
    body = (
      <MessageView
        title={s.loadFailed}
        actionLabel={s.retry}
        actionA11y={s.retryLabel}
        onAction={() => void query.refetch()}
      />
    );
  } else if (!hasReelEntry(query.data.clips.length)) {
    body = <MessageView title={s.empty} />;
  } else {
    body = (
      <View style={styles.flex}>
        <View style={styles.stage}>
          <ReelPlayer
            key={replayCount}
            clips={query.data.clips}
            fields={query.data.fields}
            urls={query.data.urls}
            startId={replayCount === 0 ? (startId ?? null) : null}
            onClipChange={setCurrentId}
          />
        </View>
        {isMine ? <DeleteMyRecords challengeId={id} clips={query.data.clips} /> : null}
      </View>
    );
  }

  const reply = async () => {
    const recordId = currentId ?? query.data?.clips[0]?.record_id;
    if (!recordId) return;
    setNotice(null);
    try {
      if (!(await openReplyToChallengeRecord(router, id, recordId))) setNotice(chatStrings.replyOpenFailed);
    } catch {
      setNotice(chatStrings.replyOpenFailed);
    }
  };

  const start = async (intent: 'save' | 'share') => {
    setNotice(null);
    const res = await startReelMerge(getMergeRunner(), {
      challengeId: id,
      userId,
      dayKey: day,
      title: titleQuery.data ?? null,
      intent,
    });
    setNotice(res.message);
  };
  const showActions = isDayKey(day) && query.data !== undefined && hasReelEntry(query.data.clips.length);
  // 제목을 읽는 동안은 기다린다(못 읽으면 대체 제목으로 진행).
  const canStart = showActions && canShareReel(query.data?.clips ?? []) && !titleQuery.isPending;
  const showSocial = isDayKey(day) && query.data !== undefined && hasReelEntry(query.data.clips.length);

  return (
    <SafeAreaView style={styles.screen}>
      {back}
      <View style={styles.flex}>{body}</View>
      {showActions ? (
        <View style={styles.actions}>
          <View style={styles.buttonRow}>
            <AppButton
              label={reelStrings.replay}
              accessibilityLabel={reelStrings.replayLabel}
              variant="secondary"
              icon="refresh"
              // 다시 보기는 다시 읽지 않고 플레이어만 새로 그린다(오프라인에서도 되고, 재조회 실패로 오류 화면이 되지 않게). 만료된 URL은 플레이어가 재발급한다(REEL-R13).
              onPress={() => setReplayCount((n) => n + 1)}
            />
            <AppButton
              label={reelStrings.save}
              accessibilityLabel={reelStrings.saveLabel}
              disabled={!canStart}
              onPress={() => void start('save')}
            />
            <AppButton
              label={reelStrings.share}
              accessibilityLabel={reelStrings.shareLabel}
              disabled={!canStart}
              onPress={() => void start('share')}
            />
            {session ? (
              <AppButton
                label={chatStrings.replyRecord}
                accessibilityLabel={chatStrings.replyRecordLabel}
                variant="secondary"
                onPress={() => void reply()}
              />
            ) : null}
            {!isMine && session ? (
              <AppButton
                label={reportStrings.report}
                accessibilityLabel={reportStrings.reportLabel}
                variant="secondary"
                textColor={lightColors.danger}
                borderColor={lightColors.danger}
                onPress={() => setReportIds((query.data?.clips ?? []).map((c) => c.record_id))}
              />
            ) : null}
          </View>
          {notice ? (
            <AppText variant="caption" color={lightColors.textMuted} accessibilityLiveRegion="polite">
              {notice}
            </AppText>
          ) : null}
        </View>
      ) : null}
      {showSocial ? (
        <SocialSection
          target={{ type: 'day_reel', userId, challengeId: id, dayKey: day }}
          challengeId={id}
          me={session?.userId ?? null}
        />
      ) : null}
      {reportIds ? (
        <ContentActionsSheet
          userId={null}
          name=""
          report={{ type: 'record', ids: reportIds }}
          startWithReport
          visible
          onClose={() => setReportIds(null)}
        />
      ) : null}
    </SafeAreaView>
  );
}

/** 내 기록 삭제(REC-R12): 버튼 → 그날 내 기록 목록 → 확인 → 삭제. 삭제가 끝나면 하루 영상을 다시 읽는다. */
function DeleteMyRecords({ challengeId, clips }: { challengeId: string; clips: ReelClip[] }) {
  const s = recordStrings.manage;
  const remove = useDeleteRecord();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const now = new Date();

  const confirm = (clip: ReelClip) =>
    Alert.alert(s.confirmTitle, s.confirmBody, [
      { text: s.confirmNo, style: 'cancel' },
      {
        text: s.confirmYes,
        style: 'destructive',
        onPress: () => {
          setError(null);
          remove.mutateAsync({ recordId: clip.record_id, challengeId }).then(
            () => setOpen(false),
            () => setError(s.failed),
          );
        },
      },
    ]);

  if (!open) {
    return (
      <View style={styles.deleteEntry}>
        <AppButton
          label={s.deleteEntry}
          accessibilityLabel={s.deleteEntryLabel}
          variant="secondary"
          icon="trash"
          textColor={lightColors.danger}
          borderColor={lightColors.danger}
          onPress={() => setOpen(true)}
        />
      </View>
    );
  }
  return (
    <ScrollView style={styles.pick} contentContainerStyle={styles.pickContent}>
      <AppText variant="heading" accessibilityRole="header">
        {s.pickTitle}
      </AppText>
      {error ? (
        <AppText variant="body" color={lightColors.danger} accessibilityRole="alert">
          {error}
        </AppText>
      ) : null}
      {clips.map((clip, i) => {
        const when = formatWhen(new Date(clip.captured_at), now);
        return (
          <AppButton
            key={clip.record_id}
            label={s.clipLabel(i + 1, when)}
            accessibilityLabel={s.clipDeleteLabel(i + 1, when)}
            variant="secondary"
            textColor={lightColors.danger}
            borderColor={lightColors.danger}
            disabled={remove.isPending}
            onPress={() => confirm(clip)}
          />
        );
      })}
      <AppButton
        label={s.pickClose}
        accessibilityLabel={s.pickCloseLabel}
        variant="ghost"
        onPress={() => setOpen(false)}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: lightColors.background },
  header: { flexDirection: 'row', paddingHorizontal: space.sm, paddingTop: space.sm },
  flex: { flex: 1 },
  stage: { flex: 1, marginHorizontal: space.screen, borderRadius: radius.md, overflow: 'hidden' },
  actions: { paddingHorizontal: space.screen, paddingVertical: space.md, gap: space.sm },
  buttonRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  deleteEntry: { paddingHorizontal: space.screen, paddingTop: space.md },
  pick: { maxHeight: 280 },
  pickContent: { paddingHorizontal: space.screen, paddingVertical: space.md, gap: space.sm },
});
