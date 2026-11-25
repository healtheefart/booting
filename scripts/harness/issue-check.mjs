// PR 본문에서 이슈 번호(#N)가 있어야 할 자리에 없는 줄을 찾는다(Node 내장만).
// "없음"은 merge.mjs와 같은 규칙이다: 앞뒤 공백을 지운 값이 정확히 `없음`일 때만 없음으로 본다.
import { section, stripFences } from './lib/md.mjs';

const HAS_ISSUE = /#\d+/;
const LABEL = /^(?:\*\*)?(?:다음 단계로 넘길 것|후속)/;
const isNone = (t) => /^(?:\*\*)?(?:다음 단계로 넘길 것|후속)\s*[:：]?(?:\*\*)?\s*[:：]?\s*없음$/.test(t.trim());
const ITEM = /^\s*(?:[-*+]|\d+\.)\s+(.*)$/;

/** 번호 없는 줄 목록. 없으면 []. */
export function missingIssueRefs(prBody) {
  const body = String(prBody ?? '');
  const out = [];
  const human = section(body, '사람 확인 필요');
  if (human === null) return ['## 사람 확인 필요 절 없음'];
  if (human.trim() === '') out.push('## 사람 확인 필요 절이 비어 있음');
  else if (human.trim() !== '없음') {
    // 정확한 `없음`이 아니면 번호 없는 줄은 모두 문제다(꾸민 `**없음**`도 merge.mjs가 거부하므로 여기서 먼저 알린다).
    for (const line of human.split(/\r?\n/)) {
      if (line.trim() && !HAS_ISSUE.test(line)) out.push(line.trim());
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
    if (m && LABEL.test(m[1]) && !HAS_ISSUE.test(line) && !isNone(m[1])) out.push(line.trim());
  }
  return [...new Set(out)];
}
