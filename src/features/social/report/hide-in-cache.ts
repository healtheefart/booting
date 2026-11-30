import type { QueryClient } from '@tanstack/react-query';

import type { ReportTarget } from './report-schema';

// 신고 직후 신고한 사람의 캐시에서 대상을 바로 뺀다(SOC-R5). 서버는 RLS(is_hidden_for_me)로 계속 숨기므로
// 다시 읽어도 돌아오지 않는다. 기능마다 캐시 모양이 달라(채팅 페이지, 댓글 목록, 하루 영상 클립) 모든 쿼리의
// 목록(배열)을 훑어 id가 같은 항목만 뺀다. 목록이 아닌 값과 무한 스크롤 커서(pageParams)는 건드리지 않고,
// 바뀌지 않은 부분은 같은 참조를 둔다.

/** 대상 종류별로 항목에서 대상 id를 담는 열. 기록은 하루 영상 클립의 record_id도 본다 */
const ID_FIELDS: Record<Exclude<ReportTarget, 'user'>, readonly string[]> = {
  record: ['id', 'record_id'],
  comment: ['id'],
  message: ['id'],
};

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && Object.getPrototypeOf(v) === Object.prototype;

function strip(value: unknown, id: string, fields: readonly string[]): unknown {
  if (Array.isArray(value)) {
    let changed = false;
    const out: unknown[] = [];
    for (const item of value) {
      if (isPlainObject(item) && fields.some((f) => item[f] === id)) {
        changed = true;
        continue;
      }
      const next = strip(item, id, fields);
      if (next !== item) changed = true;
      out.push(next);
    }
    return changed ? out : value;
  }
  if (isPlainObject(value)) {
    let changed = false;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      // 무한 스크롤 커서는 목록 항목이 아니다(빼면 pages와 개수가 어긋난다)
      const next = k === 'pageParams' ? v : strip(v, id, fields);
      if (next !== v) changed = true;
      out[k] = next;
    }
    return changed ? out : value;
  }
  return value;
}

export function hideReportedInCache(qc: QueryClient, target: { type: ReportTarget; id: string }): void {
  if (target.type === 'user') return;
  const fields = ID_FIELDS[target.type];
  for (const query of qc.getQueryCache().getAll()) {
    const data = query.state.data;
    const next = strip(data, target.id, fields);
    if (next !== data) qc.setQueryData(query.queryKey, next);
  }
}
