import { z } from 'zod';

// 챙겨주기 푸시 data 해석(CARE-R4, R5, R9). data 모양은 DB 함수 care_push_round·care_notify가 만든다.
// care_status의 reminderId는 그만 받기 통보처럼 특정 챙겨주기가 없을 때 빠진다.

const pushDataSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('care_reminder'), reminderId: z.string().uuid() }),
  z.object({
    kind: z.literal('care_status'),
    groupId: z.string().uuid(),
    reminderId: z
      .string()
      .uuid()
      .nullish()
      .transform((v) => v ?? null),
  }),
]);

export type CarePushData = z.infer<typeof pushDataSchema>;

export function parseCarePushData(data: unknown): CarePushData | null {
  const r = pushDataSchema.safeParse(data);
  return r.success ? r.data : null;
}

export const CARE_ACK_ACTION = 'ack';
// 알림 본문을 그냥 눌렀을 때 expo-notifications가 주는 액션 식별자(Notifications.DEFAULT_ACTION_IDENTIFIER와 같은 값).
export const DEFAULT_ACTION_IDENTIFIER = 'expo.modules.notifications.actions.DEFAULT';

// expo-notifications를 import하지 않는 상수. 등록은 화면 쪽(Task 9)에서 한다.
export const CARE_CATEGORY = {
  id: 'care_reminder',
  actions: [{ identifier: CARE_ACK_ACTION, buttonTitle: '확인', options: { opensAppToForeground: true } }],
} as const;

export type CareNotificationAction = { type: 'acknowledge'; reminderId: string } | { type: 'open'; href: string };

export function careNotificationAction(resp: {
  actionIdentifier: string;
  data: unknown;
}): CareNotificationAction | null {
  const d = parseCarePushData(resp.data);
  if (!d) return null;
  if (resp.actionIdentifier === CARE_ACK_ACTION) {
    return d.kind === 'care_reminder' ? { type: 'acknowledge', reminderId: d.reminderId } : null;
  }
  if (resp.actionIdentifier !== DEFAULT_ACTION_IDENTIFIER) return null;
  if (d.kind === 'care_reminder') return { type: 'open', href: `/(modals)/care-ack/${d.reminderId}` };
  return {
    type: 'open',
    href: d.reminderId ? `/group/${d.groupId}/care/${d.reminderId}` : `/group/${d.groupId}?tab=care`,
  };
}
