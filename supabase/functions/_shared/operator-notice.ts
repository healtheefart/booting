/**
 * 운영자 신고 알림(SOC-R14, 결정 #21). notify-operator 한 번 호출의 판단을 순수하게 둔다(Deno·Node 공용).
 * DB는 deps로 받아 Jest에서 가짜로 바꾸고, Deno 셸(`notify-operator/index.ts`)은 deps를 넘기기만 한다.
 * 알림 본문에는 대상 종류·사유·접수 시각만 쓴다. detail·닉네임·영상 경로·id를 넣지 않고 로그에도 남기지 않는다.
 */
import { isAuthorized } from './auth.ts';

export type ReportSummary = { target_type: string; reason: string; created_at: string };

const TARGET_NAMES: Record<string, string> = { record: '기록', comment: '댓글', message: '메시지', user: '사용자' };
// 앱 신고 시트의 사유 이름과 같다(SOC-R5)
const REASON_NAMES: Record<string, string> = {
  spam: '스팸',
  abuse: '욕설·괴롭힘',
  sexual: '음란물',
  violence: '폭력',
  other: '기타',
};
const UNKNOWN = '알 수 없음';
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

const nameOf = (names: Record<string, string>, key: string): string =>
  Object.prototype.hasOwnProperty.call(names, key) ? names[key]! : UNKNOWN;

/** 접수 시각을 KST `MM/DD HH:mm`으로. 읽을 수 없으면 null */
function kstTime(iso: string): string | null {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  const d = new Date(t + KST_OFFSET_MS);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(d.getUTCMonth() + 1)}/${two(d.getUTCDate())} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`;
}

/** 운영자 푸시 문구. 넘겨받은 객체에 다른 값(detail 등)이 있어도 세 값만 읽는다. 예: "신고 1건: 기록 · 스팸 · 11/23 12:00" */
export function buildOperatorNotice(r: ReportSummary): { title: string; body: string } {
  const parts = [nameOf(TARGET_NAMES, r.target_type), nameOf(REASON_NAMES, r.reason)];
  const at = kstTime(r.created_at);
  if (at) parts.push(at);
  return { title: '부팅 신고 접수', body: `신고 1건: ${parts.join(' · ')}` };
}

export type NotifyOperatorDeps = {
  /** Edge Function 시크릿 NOTIFY_OPERATOR_SECRET(Vault notify_operator_secret과 같은 값) */
  secret: string;
  /** Edge Function 시크릿 OPERATOR_USER_ID(운영자 앱 계정의 profiles.id) */
  operatorUserId: string;
  /** 신고 행(service_role). 없으면 null */
  fetchReport(id: string): Promise<ReportSummary | null>;
  /**
   * 운영자 푸시 한 건을 push_outbox에 넣고 신고에 알림 표시(notified_at)를 남긴다(한 트랜잭션, RPC enqueue_operator_notice).
   * 이미 알린 신고면 넣지 않고 false(cron 재알림과 겹친 깨우기, #194). send-push가 outbox를 보낸다.
   */
  enqueue(p: { reportId: string; userId: string; title: string; body: string }): Promise<boolean>;
  log(line: string): void;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function reportIdOf(rawBody: string): string | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) return null;
  const id = (parsed as { report_id?: unknown }).report_id;
  return typeof id === 'string' && UUID.test(id) ? id : null;
}

/**
 * 인증(Bearer 비밀) → 본문의 report_id → 신고 행 → 운영자 push_outbox 한 건.
 * 비밀이 틀리면 401로 아무것도 읽거나 넣지 않는다. 운영자 설정이 없으면 500(고정 문구만 로그).
 */
export async function handleNotifyOperator(
  authHeader: string | null,
  rawBody: string,
  deps: NotifyOperatorDeps,
): Promise<{ status: 200 | 400 | 401 | 404 | 500 }> {
  if (!isAuthorized(authHeader, deps.secret)) return { status: 401 };
  if (!UUID.test(deps.operatorUserId)) {
    deps.log('notify-operator: operator not configured');
    return { status: 500 };
  }
  const id = reportIdOf(rawBody);
  if (!id) return { status: 400 };
  const report = await deps.fetchReport(id);
  if (!report) return { status: 404 };
  const queued = await deps.enqueue({ reportId: id, userId: deps.operatorUserId, ...buildOperatorNotice(report) });
  deps.log(queued ? 'notify-operator: queued 1' : 'notify-operator: already notified');
  return { status: 200 };
}
