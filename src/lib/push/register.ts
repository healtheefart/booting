import { registrationAction } from './registration';
import type { StoredPushToken } from './token-store';

// 푸시 토큰 등록 순서(AUTH-R7). 온보딩 뒤(로그인 상태)와 앱 시작마다 부른다.
// 실기기·EAS 프로젝트 id·지원 플랫폼이 있어야 하고, 권한이 없으면 한 번 묻는다. 거부해도 앱은 그대로 쓴다.

export type PermissionStatus = 'granted' | 'denied' | 'undetermined';

export type PushRegistrationDeps = {
  userId: string;
  isDevice: boolean;
  /** app.config.ts `extra.eas.projectId`. 없으면 등록하지 않는다 */
  projectId: string | null | undefined;
  platform: 'ios' | 'android' | null;
  getPermission(): Promise<PermissionStatus>;
  requestPermission(): Promise<PermissionStatus>;
  getToken(projectId: string): Promise<string>;
  readStored(): Promise<StoredPushToken | null>;
  saveStored(v: StoredPushToken): Promise<void>;
  register(a: { token: string; platform: 'ios' | 'android'; previous: string | null }): Promise<void>;
  /** false면 취소됐다(로그아웃 등으로 정리됨). 그 뒤에는 등록·저장하지 않고 'skipped' */
  isActive?(): boolean;
};

export type PushRegistrationResult = 'skipped' | 'denied' | 'unchanged' | 'registered';

export async function runPushRegistration(deps: PushRegistrationDeps): Promise<PushRegistrationResult> {
  if (!deps.isDevice || !deps.projectId || deps.platform === null) return 'skipped';
  let status = await deps.getPermission();
  if (status === 'undetermined') status = await deps.requestPermission();
  if (status !== 'granted') return 'denied';
  const token = await deps.getToken(deps.projectId);
  const saved = await deps.readStored();
  // 다른 사용자로 저장된 토큰이면 비교하지 않고 새 사용자로 등록한다
  const stored = saved && saved.userId === deps.userId ? saved.token : null;
  const action = registrationAction(stored, token);
  if (action.kind === 'none') return 'unchanged';
  const active = deps.isActive ?? (() => true);
  if (!active()) return 'skipped';
  await deps.register({ token: action.token, platform: deps.platform, previous: action.previous });
  if (!active()) return 'skipped';
  await deps.saveStored({ userId: deps.userId, token: action.token });
  return 'registered';
}

/** Platform.OS → push_tokens.platform */
export function pushPlatform(os: string): 'ios' | 'android' | null {
  return os === 'ios' || os === 'android' ? os : null;
}
