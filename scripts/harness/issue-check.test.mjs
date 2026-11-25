import { test } from 'node:test';
import assert from 'node:assert/strict';
import { missingIssueRefs } from './issue-check.mjs';

const body = (human, security = '| a | 구현됨 |') =>
  ['## 요약', 'x', '', '## 보안', security, '', '## 사람 확인 필요', human, '', '## 이슈', 'Closes #1'].join('\n');

test('missingIssueRefs passes 없음', () => {
  assert.deepEqual(missingIssueRefs(body('없음')), []);
  assert.deepEqual(missingIssueRefs(body('없음').replace(/\n/g, '\r\n')), []);
});

test('missingIssueRefs flags item without number', () => {
  assert.deepEqual(missingIssueRefs(body('- 정책 값 확인\n- 상한 확인 #12')), ['- 정책 값 확인']);
});

test('missingIssueRefs flags 미룸 row without number', () => {
  const r = missingIssueRefs(body('없음', '| 위험 | 미룸: 다음 단계 |\n| 위험2 | 미룸: 사유 #7 |'));
  assert.deepEqual(r, ['| 위험 | 미룸: 다음 단계 |']);
});

test('missingIssueRefs flags 후속 and 다음 단계로 넘길 것 items', () => {
  const b = body('없음') + '\n- 후속: 배지 수정\n- 다음 단계로 넘길 것: 알림 #3\n- 다음 단계로 넘길 것: 캐시';
  assert.deepEqual(missingIssueRefs(b), ['- 후속: 배지 수정', '- 다음 단계로 넘길 것: 캐시']);
});

test('missingIssueRefs flags missing 사람 확인 필요 section', () => {
  assert.deepEqual(missingIssueRefs('## 요약\nx'), ['## 사람 확인 필요 절 없음']);
});

test('missingIssueRefs accepts 없음 for 후속 and 다음 단계로 넘길 것', () => {
  const b = body('없음') + '\n- 후속: 없음\n- 다음 단계로 넘길 것: 없음';
  assert.deepEqual(missingIssueRefs(b), []);
});

test('missingIssueRefs accepts only exact 없음 after trim (merge.mjs와 같은 규칙)', () => {
  assert.deepEqual(missingIssueRefs(body('  없음  ')), []);
  for (const h of ['**없음**', '`없음`', '없 음', '없음.']) {
    assert.notDeepEqual(missingIssueRefs(body(h)), [], h);
  }
  assert.deepEqual(missingIssueRefs(body('')), ['## 사람 확인 필요 절이 비어 있음']);
  assert.deepEqual(missingIssueRefs(body('- 정책 확인 #4')), []);
  const b = body('없음') + '\n- 후속: **없음**\n- 다음 단계로 넘길 것: 없음.';
  assert.deepEqual(missingIssueRefs(b), ['- 후속: **없음**', '- 다음 단계로 넘길 것: 없음.']);
  assert.deepEqual(missingIssueRefs(body('없음') + '\n- **후속:** 없음'), []);
});
