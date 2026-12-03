import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LoadingView, MessageView } from '@/components/state';
import { AppButton, AppText } from '@/components/ui';
import { lightColors, radius, space } from '@/src/lib/theme';
import { careDetailActions } from './detail';
import { careErrorText } from './errors';
import { careStatusLabel, formatCareMessage } from './format';
import { useAcknowledge, useCareReminder } from './hooks';
import { careStrings } from './strings';

// 확인 모달(CARE-R4). 전 연령이 쓰므로 메시지를 크게, "확인" 버튼은 촬영 버튼만큼 큰 버튼(size="large")으로 만든다.
// 이미 확인한 것이면 완료 표시만 한다. 보낸 사람이 열면 상태만 보이고 확인 버튼은 없다. 화면 이동은 부르는 쪽(app/)이 한다.
const s = careStrings.ack;
const c = careStrings.common;

export function CareAck({ reminderId, myId, onClose }: { reminderId: string; myId: string; onClose: () => void }) {
  const reminder = useCareReminder(reminderId, myId);
  const ack = useAcknowledge();
  const [error, setError] = useState<string | null>(null);
  const row = reminder.data ?? null;

  let body: React.ReactNode;
  if (reminder.isPending) {
    body = <LoadingView label={c.loading} />;
  } else if (reminder.isError) {
    body = (
      <MessageView
        title={c.loadFailed}
        actionLabel={c.retry}
        actionA11y={c.retryLabel}
        onAction={() => void reminder.refetch()}
      />
    );
  } else if (row === null) {
    body = <MessageView title={careStrings.detail.notFound} body={careStrings.detail.notFoundBody} />;
  } else {
    const canAck = careDetailActions({ row, stopped: false }).canAcknowledge;
    const done = row.role === 'received' && row.acknowledged_at !== null;
    // 큰 글씨·긴 메시지에서도 확인 버튼까지 닿게 스크롤 안에 둔다(짧으면 가운데).
    body = (
      <ScrollView style={styles.flex} contentContainerStyle={styles.body}>
        <View style={styles.card}>
          <AppText variant="body" color={lightColors.textMuted} style={styles.center}>
            {s.from(row.sender_nickname)}
          </AppText>
          <AppText variant="display" accessibilityRole="header" style={styles.center}>
            {formatCareMessage(row.message, row.emoji)}
          </AppText>
          {row.role === 'sent' ? (
            <AppText variant="heading" style={styles.center}>
              {careStatusLabel(row)}
            </AppText>
          ) : null}
        </View>
        {canAck ? (
          <AppButton
            label={ack.isPending ? c.loading : s.acknowledge}
            accessibilityLabel={s.acknowledgeLabel}
            size="large"
            icon="check"
            disabled={ack.isPending}
            onPress={() => {
              setError(null);
              ack
                .mutateAsync({ groupId: row.group_id, reminderId: row.reminder_id })
                .catch((e: unknown) => setError(careErrorText(e)));
            }}
          />
        ) : null}
        {done ? (
          <View style={styles.done} accessibilityLiveRegion="polite">
            <AppText variant="title" color={lightColors.success} style={styles.center}>
              {s.done}
            </AppText>
            <AppText variant="body" color={lightColors.textMuted} style={styles.center}>
              {s.doneBody}
            </AppText>
          </View>
        ) : null}
        {error ? (
          <AppText variant="body" color={lightColors.danger} accessibilityRole="alert" style={styles.center}>
            {error}
          </AppText>
        ) : null}
      </ScrollView>
    );
  }

  return (
    <SafeAreaView style={styles.screen}>
      <AppText variant="heading" accessibilityRole="header">
        {s.title}
      </AppText>
      {body}
      <AppButton label={c.close} accessibilityLabel={s.closeLabel} variant="secondary" onPress={onClose} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: lightColors.background, padding: space.screen, gap: space.lg },
  flex: { flex: 1 },
  body: { flexGrow: 1, justifyContent: 'center', gap: space.xl },
  card: {
    backgroundColor: lightColors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: lightColors.border,
    paddingVertical: space.xxl,
    paddingHorizontal: space.xl,
    gap: space.md,
  },
  center: { textAlign: 'center' },
  done: { gap: space.sm },
});
