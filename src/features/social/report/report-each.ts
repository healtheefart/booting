import type { ReportTarget } from './report-schema';

// 신고 대상 묶음(SOC-R5). 메시지·댓글·사용자는 한 건, 하루 영상은 그날 클립(record) 전부다(사람 결정, 신고 진입점 A안).
// 서버는 기존 report_content를 대상마다 부른다(같은 대상 재신고는 서버가 무시하므로 다시 시도해도 안전하다).

export type ReportSubject = { type: ReportTarget; id: string } | { type: ReportTarget; ids: readonly string[] };

export const subjectTargets = (s: ReportSubject): { type: ReportTarget; id: string }[] =>
  'ids' in s ? s.ids.map((id) => ({ type: s.type, id })) : [{ type: s.type, id: s.id }];

/** 대상마다 차례로 보낸다. 하나가 실패해도 나머지를 끝까지 보내고 성공·실패 id를 나눠 돌려준다 */
export async function reportEach(
  targets: { type: ReportTarget; id: string }[],
  send: (t: { type: ReportTarget; id: string }) => Promise<void>,
): Promise<{ done: string[]; failed: string[] }> {
  const done: string[] = [];
  const failed: string[] = [];
  for (const t of targets) {
    try {
      await send(t);
      done.push(t.id);
    } catch {
      failed.push(t.id);
    }
  }
  return { done, failed };
}
