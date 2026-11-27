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

/** expo-notifications 가운데 카테고리 등록만(테스트에서 주입). */
export type CareCategoryRegistrar = {
  setNotificationCategoryAsync(
    id: string,
    actions: { identifier: string; buttonTitle: string; options: { opensAppToForeground: boolean } }[],
  ): Promise<unknown>;
};

/** 챙겨주기 푸시의 "확인" 버튼 카테고리를 등록한다. id는 DB가 push_outbox.category_id에 넣는 값과 같다. */
export async function configureCareNotifications(n: CareCategoryRegistrar): Promise<void> {
  await n.setNotificationCategoryAsync(
    CARE_CATEGORY.id,
    CARE_CATEGORY.actions.map((a) => ({
      identifier: a.identifier,
      buttonTitle: a.buttonTitle,
      options: { ...a.options },
    })),
  );
}

/**
 * 챙겨주기 알림 응답 처리(CARE-R4, R5, R9). 챙겨주기 data가 아니면 false.
 * "확인" 버튼: 앱이 열리면 확인 모달을 바로 열고(느린 네트워크에서도 화면이 멈춰 보이지 않게) 확인을 부른다.
 * 성공하면 모달이 새 상태를 읽어 완료를 보여 주고, 실패(오프라인 등)하면 모달의 확인 버튼으로 다시 누르게 한다.
 * 확인 중에 모달 버튼을 눌러도 이미 확인한 것은 아무것도 하지 않아 보호자 통보는 1건이다. 오류 내용은 남기지 않는다.
 * 본문 탭: 확인하지 않고 그 경로를 연다.
 */
export async function handleCareResponse(
  resp: { actionIdentifier: string; data: unknown },
  deps: { acknowledge(reminderId: string): Promise<void>; navigate(href: string): void },
): Promise<boolean> {
  const action = careNotificationAction(resp);
  if (!action) return false;
  if (action.type === 'open') {
    deps.navigate(action.href);
    return true;
  }
  deps.navigate(`/(modals)/care-ack/${action.reminderId}`);
  await deps.acknowledge(action.reminderId).catch(() => undefined);
  return true;
}
