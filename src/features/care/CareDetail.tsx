import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BackButton } from '@/components/back-button';
import { LoadingView, MessageView } from '@/components/state';
import { AppButton, AppText } from '@/components/ui';
import { lightColors, radius, space } from '@/src/lib/theme';
import { careDetailActions, formatSentAt } from './detail';
import { careErrorText } from './errors';
import { careStatusLabel, formatCareMessage, formatRepeat } from './format';
import { useAcknowledge, useCancelCare, useCareReminder, useCareStopped, useResumeCare, useStopCare } from './hooks';
import { careStrings } from './strings';

// 챙겨주기 상세(CARE-R4, R9, R17, R18). 받은 것: 확인, 그만 받기 / 다시 받기. 보낸 것: 상태, 다시 알리는 중이면 취소.
// 버튼을 보일지는 careDetailActions가 정하고, 최종 판정은 RPC가 한다. 화면 이동은 부르는 쪽(app/)이 한다.
const s = careStrings.detail;
const c = careStrings.common;

export function CareDetail({ reminderId, myId, onBack }: { reminderId: string; myId: string; onBack: () => void }) {
  const reminder = useCareReminder(reminderId, myId);
  const row = reminder.data ?? null;
  const received = row?.role === 'received';
  const stopped = useCareStopped(row?.group_id ?? '', row?.sender_id ?? '', received);
  const ack = useAcknowledge();
  const stop = useStopCare();
  const resume = useResumeCare();
  const cancel = useCancelCare();
  const [error, setError] = useState<string | null>(null);
  const busy = ack.isPending || stop.isPending || resume.isPending || cancel.isPending;

  const header = (
    <View style={styles.header}>
      <View style={styles.topBar}>
        <BackButton accessibilityLabel={c.backLabel} onPress={onBack} />
      </View>
      <AppText variant="title" accessibilityRole="header">
        {s.title}
      </AppText>
    </View>
  );

  if (reminder.isPending || (received && stopped.isPending)) {
    return (
      <SafeAreaView style={styles.screen}>
        {header}
        <LoadingView label={c.loading} />
      </SafeAreaView>
    );
  }
  if (reminder.isError || (received && stopped.isError)) {
    return (
      <SafeAreaView style={styles.screen}>
        {header}
        <MessageView
          title={c.loadFailed}
          actionLabel={c.retry}
          actionA11y={c.retryLabel}
          onAction={() => {
            void reminder.refetch();
            if (received) void stopped.refetch();
          }}
        />
      </SafeAreaView>
    );
  }
  if (row === null) {
    return (
      <SafeAreaView style={styles.screen}>
        {header}
        <MessageView title={s.notFound} body={s.notFoundBody} />
      </SafeAreaView>
    );
  }

  const actions = careDetailActions({ row, stopped: stopped.data === true });
  const target = { groupId: row.group_id, reminderId: row.reminder_id };
  const senderTarget = { ...target, senderId: row.sender_id };
  const run = (p: Promise<unknown>) => {
    setError(null);
    p.catch((e: unknown) => setError(careErrorText(e)));
  };

  const confirmStop = () =>
    Alert.alert(s.stopTitle, s.stopBody(row.sender_nickname), [
      { text: s.keep, style: 'cancel' },
      { text: s.stopConfirm, style: 'destructive', onPress: () => run(stop.mutateAsync(senderTarget)) },
    ]);
  const confirmCancel = () =>
    Alert.alert(s.cancelTitle, s.cancelBody, [
      { text: s.keep, style: 'cancel' },
      { text: s.cancelConfirm, style: 'destructive', onPress: () => run(cancel.mutateAsync(target)) },
    ]);

  return (
    <SafeAreaView style={styles.screen}>
      {header}
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <AppText variant="title">{formatCareMessage(row.message, row.emoji)}</AppText>
          <AppText variant="body" color={lightColors.textMuted}>
            {row.role === 'sent' ? s.sentTo(row.receiver_nickname) : s.receivedFrom(row.sender_nickname)}
          </AppText>
          <View style={styles.status}>
            <AppText variant="label">{careStatusLabel(row)}</AppText>
          </View>
          {row.role === 'sent' ? (
            <View style={styles.meta}>
              <AppText variant="caption" color={lightColors.textMuted}>
                {formatRepeat(row.repeat_interval_min, row.max_repeats)}
              </AppText>
              <AppText variant="caption" color={lightColors.textMuted}>
                {s.sentAt(formatSentAt(row.created_at))}
              </AppText>
            </View>
          ) : null}
        </View>
        {actions.canAcknowledge ? (
          <AppButton
            label={s.acknowledge}
            accessibilityLabel={s.acknowledgeLabel}
            size="large"
            icon="check"
            disabled={busy}
            onPress={() => run(ack.mutateAsync(target))}
          />
        ) : null}
        {received && row.acknowledged_at !== null ? (
          <AppText variant="label" color={lightColors.success}>
            {s.acknowledged}
          </AppText>
        ) : null}
        {actions.canCancel ? (
          <AppButton
            label={s.cancel}
            accessibilityLabel={s.cancelLabel}
            variant="secondary"
            disabled={busy}
            onPress={confirmCancel}
          />
        ) : null}
        {actions.canResume ? (
          <View style={styles.meta}>
            <AppText variant="body" color={lightColors.textMuted}>
              {s.stopping}
            </AppText>
            <AppButton
              label={s.resume}
              accessibilityLabel={s.resumeLabel(row.sender_nickname)}
              variant="secondary"
              disabled={busy}
              onPress={() => run(resume.mutateAsync(senderTarget))}
            />
          </View>
        ) : null}
        {actions.canStop ? (
          <AppButton
            label={s.stop}
            accessibilityLabel={s.stopLabel(row.sender_nickname)}
            variant="secondary"
            disabled={busy}
            onPress={confirmStop}
          />
        ) : null}
        {error ? (
          <AppText variant="body" color={lightColors.danger} accessibilityRole="alert">
            {error}
          </AppText>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: lightColors.background },
  header: { paddingHorizontal: space.screen, paddingTop: space.md, gap: space.md },
  topBar: { flexDirection: 'row', alignItems: 'center' },
  content: { padding: space.screen, gap: space.lg },
  card: {
    backgroundColor: lightColors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: lightColors.border,
    padding: space.xl,
    gap: space.sm,
  },
  status: {
    alignSelf: 'flex-start',
    backgroundColor: lightColors.surfaceMuted,
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
  },
  meta: { gap: space.xs },
});
