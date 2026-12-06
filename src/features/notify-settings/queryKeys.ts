// TanStack Query 키(conventions: 기능별 queryKeys.ts 한곳).
// 알림 설정 저장(set_notify_settings) 뒤에는 `notifyKeys.settings(uid)`를 무효화한다.
export const notifyKeys = {
  all: ['notify-settings'] as const,
  settings: (uid: string) => ['notify-settings', uid] as const,
  /** 저장 mutation 키. 진행 중인 저장이 남았는지 셀 때 쓴다 */
  save: (uid: string) => ['notify-settings', uid, 'save'] as const,
};
