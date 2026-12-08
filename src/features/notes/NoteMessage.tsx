import { Pressable, StyleSheet, View } from 'react-native';

import { AppButton, AppText } from '@/components/ui';
import { lightColors, radius, space } from '@/src/lib/theme';

import { noteState } from './note-state';
import type { NotePressProps } from './press-props';
import type { NoteDetail } from './queries';
import { noteStrings as s } from './strings';

// 채팅 속 쪽지 메시지(CHAT-R16, NOTE-R2, R5, R7, R13).
// 보낸 사람, 쪽지 글, 받는 사람별 상태(답장 기다림·답함·답장 시간이 지났어요)를 보이고,
// 내가 받는 사람이고 답장을 기다리는 중이면 [답장하기]를 보인다. 상세가 아직 안 왔으면 글만 보인다.
// 전체 쪽지는 받는 사람마다 이름과 상태, 1대1·일부 쪽지는 받는 사람 한 명이라 상태만 보인다.
// 큰 글씨에서도 쪽지 글이 잘리지 않게 줄 수를 제한하지 않는다. 차단한 사람의 쪽지는 채팅 목록이 먼저 접는다(NOTE-R12).
export function NoteMessage({
  message,
  senderName,
  myId,
  nameOf,
  detail,
  now,
  onReply,
  pressProps,
}: {
  message: { id: string; sender_id: string | null; body: string | null; note_id?: string | null };
  senderName: string;
  myId: string;
  nameOf: (userId: string | null) => string;
  detail: NoteDetail | undefined;
  now: Date;
  onReply?: (noteId: string) => void;
  pressProps?: NotePressProps;
}) {
  const mine = message.sender_id === myId;
  const header = s.noteHeader(senderName);
  const body = message.body ?? detail?.body ?? '';
  const lines = (detail?.recipients ?? []).map((r) => {
    const state = s.state[noteState({ repliedAt: r.repliedAt, expiresAt: detail!.expiresAt }, now)];
    return detail!.audience === 'all' ? `${nameOf(r.recipientId)} ${state}` : state;
  });
  const myRow = detail?.recipients.find((r) => r.recipientId === myId);
  const canReply =
    detail !== undefined &&
    onReply !== undefined &&
    detail.senderId !== myId &&
    myRow !== undefined &&
    noteState({ repliedAt: myRow.repliedAt, expiresAt: detail.expiresAt }, now) === 'waiting';
  const label = [header, body, ...lines].join(', ');
  return (
    <View style={[styles.wrap, { alignItems: mine ? 'flex-end' : 'flex-start' }]}>
      <Pressable accessible accessibilityLabel={label} {...pressProps} style={styles.card}>
        <AppText variant="caption" color={lightColors.textMuted}>
          {header}
        </AppText>
        <AppText variant="body" style={styles.shrink}>
          {body}
        </AppText>
        {lines.map((line, i) => (
          <AppText key={`${i}:${line}`} variant="caption" color={lightColors.textMuted}>
            {line}
          </AppText>
        ))}
      </Pressable>
      {canReply ? <AppButton label={s.reply} accessibilityLabel={s.reply} onPress={() => onReply(detail.id)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
  card: {
    maxWidth: '85%',
    gap: space.xs,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: lightColors.accent,
    backgroundColor: lightColors.accentSoft,
  },
  shrink: { flexShrink: 1 },
});
