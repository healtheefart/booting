import { useState } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LoadingView, MessageView } from '@/components/state';
import { AppButton, AppText, colors } from '@/components/ui';
import { careDetailActions } from './detail';
import { careErrorText } from './errors';
import { careStatusLabel, formatCareMessage } from './format';
import { useAcknowledge, useCareReminder } from './hooks';
import { careStrings } from './strings';

// 확인 모달(CARE-R4). 전 연령이 쓰므로 메시지를 크게, "확인" 버튼은 높이 64 이상으로 만든다.
// 이미 확인한 것이면 완료 표시만 한다. 보낸 사람이 열면 상태만 보이고 확인 버튼은 없다. 화면 이동은 부르는 쪽(app/)이 한다.
const s = careStrings.ack;
const c = careStrings.common;

export function CareAck({ reminderId, myId, onClose }: { reminderId: string; myId: string; onClose: () => void }) {
  const reminder = useCareReminder(reminderId, myId);
  const ack = useAcknowledge();
  const [error, setError] = useState<string | null>(null);
  const row = reminder.data ?? null;

  const closeButton = (
    <AppButton
      label={careStrings.common.close}
      accessibilityLabel={s.closeLabel}
      background={colors.bg}
      textColor={colors.primary}
      borderColor={colors.border}
      onPress={onClose}
      style={{ minHeight: 64 }}
    />
  );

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
    body = (
      <View style={{ flex: 1, justifyContent: 'center', gap: 24 }}>
        <AppText size={18} color={colors.muted} style={{ textAlign: 'center' }}>
          {s.from(row.sender_nickname)}
        </AppText>
        <AppText size={32} weight="bold" style={{ textAlign: 'center' }} accessibilityRole="header">
          {formatCareMessage(row.message, row.emoji)}
        </AppText>
        {row.role === 'sent' ? (
          <AppText size={20} weight="bold" style={{ textAlign: 'center' }}>
            {careStatusLabel(row)}
          </AppText>
        ) : null}
        {canAck ? (
          <AppButton
            label={ack.isPending ? c.loading : s.acknowledge}
            accessibilityLabel={s.acknowledgeLabel}
            disabled={ack.isPending}
            onPress={() => {
              setError(null);
              ack
                .mutateAsync({ groupId: row.group_id, reminderId: row.reminder_id })
                .catch((e: unknown) => setError(careErrorText(e)));
            }}
            style={{ minHeight: 72 }}
          />
        ) : null}
        {done ? (
          <View style={{ gap: 8 }} accessibilityLiveRegion="polite">
            <AppText size={24} weight="bold" color={colors.primary} style={{ textAlign: 'center' }}>
              {s.done}
            </AppText>
            <AppText color={colors.muted} style={{ textAlign: 'center' }}>
              {s.doneBody}
            </AppText>
          </View>
        ) : null}
        {error ? (
          <AppText color={colors.error} accessibilityRole="alert" style={{ textAlign: 'center' }}>
            {error}
          </AppText>
        ) : null}
      </View>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg, padding: 24, gap: 16 }}>
      <AppText size={20} weight="bold">
        {s.title}
      </AppText>
      {body}
      {closeButton}
    </SafeAreaView>
  );
}
