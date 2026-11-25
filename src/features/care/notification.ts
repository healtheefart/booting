import { z } from 'zod';

// 챙겨주기 푸시 data 해석(CARE-R4, R8). data 모양은 DB 함수 care_notify·care_dispatch_due가 만든다.

const pushDataSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('care_reminder'), instanceId: z.string().uuid() }),
  z.object({ kind: z.literal('care_request'), reminderId: z.string().uuid() }),
  z.object({ kind: z.literal('care_status'), reminderId: z.string().uuid(), groupId: z.string().uuid() }),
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

export type CareNotificationAction = { type: 'acknowledge'; instanceId: string } | { type: 'open'; href: string };

export function careNotificationAction(resp: {
  actionIdentifier: string;
  data: unknown;
}): CareNotificationAction | null {
  const d = parseCarePushData(resp.data);
  if (!d) return null;
  if (resp.actionIdentifier === CARE_ACK_ACTION) {
    return d.kind === 'care_reminder' ? { type: 'acknowledge', instanceId: d.instanceId } : null;
  }
  if (resp.actionIdentifier !== DEFAULT_ACTION_IDENTIFIER) return null;
  switch (d.kind) {
    case 'care_reminder':
      return { type: 'open', href: `/(modals)/care-ack/${d.instanceId}` };
    case 'care_request':
      return { type: 'open', href: `/(modals)/care-request/${d.reminderId}` };
    case 'care_status':
      return { type: 'open', href: `/group/${d.groupId}/care/${d.reminderId}` };
  }
}
