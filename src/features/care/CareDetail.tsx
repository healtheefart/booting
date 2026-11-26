import { useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LoadingView, MessageView } from '@/components/state';
import { AppButton, AppText, colors } from '@/components/ui';
import { careDetailActions, formatSentAt } from './detail';
import { careErrorText } from './errors';
import { careStatusLabel, formatCareMessage, formatRepeat } from './format';
import { useAcknowledge, useCancelCare, useCareReminder, useCareStopped, useResumeCare, useStopCare } from './hooks';
import { careStrings } from './strings';

// 챙겨주기 상세(CARE-R4, R9, R17, R18). 받은 것: 확인, 그만 받기 / 다시 받기. 보낸 것: 상태, 다시 알리는 중이면 취소.
// 버튼을 보일지는 careDetailActions가 정하고, 최종 판정은 RPC가 한다. 화면 이동은 부르는 쪽(app/)이 한다.
const s = careStrings.detail;
const c = careStrings.common;

const outline = { background: colors.bg, textColor: colors.primary, borderColor: colors.border } as const;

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
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 24, paddingBottom: 8 }}>
      <AppButton label={c.back} accessibilityLabel={c.backLabel} {...outline} onPress={onBack} />
      <AppText size={24} weight="bold" accessibilityRole="header">
        {s.title}
      </AppText>
    </View>
  );

  if (reminder.isPending || (received && stopped.isPending)) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
        {header}
        <LoadingView label={c.loading} />
      </SafeAreaView>
    );
  }
  if (reminder.isError || (received && stopped.isError)) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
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
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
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
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      {header}
      <ScrollView contentContainerStyle={{ padding: 24, paddingTop: 8, gap: 16 }}>
        <AppText size={24} weight="bold">
          {formatCareMessage(row.message, row.emoji)}
        </AppText>
        <AppText color={colors.muted}>
          {row.role === 'sent' ? s.sentTo(row.receiver_nickname) : s.receivedFrom(row.sender_nickname)}
        </AppText>
        <AppText weight="bold">{careStatusLabel(row)}</AppText>
        {row.role === 'sent' ? (
          <View style={{ gap: 4 }}>
            <AppText color={colors.muted}>{formatRepeat(row.repeat_interval_min, row.max_repeats)}</AppText>
            <AppText color={colors.muted}>{s.sentAt(formatSentAt(row.created_at))}</AppText>
          </View>
        ) : null}
        {actions.canAcknowledge ? (
          <AppButton
            label={s.acknowledge}
            accessibilityLabel={s.acknowledgeLabel}
            disabled={busy}
            onPress={() => run(ack.mutateAsync(target))}
            style={{ minHeight: 64 }}
          />
        ) : null}
        {received && row.acknowledged_at !== null ? (
          <AppText weight="bold" color={colors.primary}>
            {s.acknowledged}
          </AppText>
        ) : null}
        {actions.canCancel ? (
          <AppButton
            label={s.cancel}
            accessibilityLabel={s.cancelLabel}
            disabled={busy}
            {...outline}
            onPress={confirmCancel}
          />
        ) : null}
        {actions.canResume ? (
          <View style={{ gap: 8 }}>
            <AppText color={colors.muted}>{s.stopping}</AppText>
            <AppButton
              label={s.resume}
              accessibilityLabel={s.resumeLabel(row.sender_nickname)}
              disabled={busy}
              {...outline}
              onPress={() => run(resume.mutateAsync(senderTarget))}
            />
          </View>
        ) : null}
        {actions.canStop ? (
          <AppButton
            label={s.stop}
            accessibilityLabel={s.stopLabel(row.sender_nickname)}
            disabled={busy}
            {...outline}
            onPress={confirmStop}
          />
        ) : null}
        {error ? (
          <AppText color={colors.error} accessibilityRole="alert">
            {error}
          </AppText>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
