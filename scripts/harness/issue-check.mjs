// PR 본문에서 이슈 번호(#N)가 있어야 할 자리에 없는 줄을 찾는다(Node 내장만).
import { section, stripFences } from './lib/md.mjs';

const HAS_ISSUE = /#\d+/;
const isNone = (t) =>
  /^(?:\*\*)?(?:다음 단계로 넘길 것|후속)(?:\*\*)?\s*[:：]?\s*(?:\*\*)?없음\.?(?:\*\*)?\s*$/.test(t);
const ITEM = /^\s*(?:[-*+]|\d+\.)\s+(.*)$/;

/** 번호 없는 줄 목록. 없으면 []. */
export function missingIssueRefs(prBody) {
  const body = String(prBody ?? '');
  const out = [];
  const human = section(body, '사람 확인 필요');
  if (human === null) return ['## 사람 확인 필요 절 없음'];
  if (human.replace(/[`*_\s]/g, '') !== '없음') {
    for (const line of human.split(/\r?\n/)) {
      if (ITEM.test(line) && !HAS_ISSUE.test(line)) out.push(line.trim());
    }
  }
  const security = section(body, '보안');
  if (security) {
    for (const line of security.split(/\r?\n/)) {
      if (/미룸\s*[:：]/.test(line) && !HAS_ISSUE.test(line)) out.push(line.trim());
    }
  }
  for (const line of stripFences(body).split(/\r?\n/)) {
    const m = ITEM.exec(line);
    if (m && /^(?:\*\*)?(?:다음 단계로 넘길 것|후속)/.test(m[1]) && !HAS_ISSUE.test(line) && !isNone(m[1]))
      out.push(line.trim());
  }
  return [...new Set(out)];
}
