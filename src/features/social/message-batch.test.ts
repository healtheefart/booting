import { batchIds, chunkIds, messageSummaryOf, splitMessageSocial, withMessageSummary } from './message-batch';
import { summarizeReactions } from './reactions';

describe('chunkIds / batchIds', () => {
  it('SOC-R1: 긴 id 목록은 한 번에 읽을 수 있는 크기로 나눈다', () => {
    expect(chunkIds(['a', 'b', 'c', 'd', 'e'], 2)).toEqual([['a', 'b'], ['c', 'd'], ['e']]);
    expect(chunkIds([], 2)).toEqual([]);
  });
  it('SOC-R1: 키용 id 묶음은 중복을 없애고 정렬한다', () => {
    expect(batchIds(['b', 'a', 'b'])).toEqual(['a', 'b']);
  });
});

describe('splitMessageSocial', () => {
  it('SOC-R1: 묶음 조회 결과를 메시지별 6종 요약과 댓글 수로 나눈다', () => {
    const r = splitMessageSocial(
      ['m1', 'm2', 'm3'],
      [
        { message_id: 'm1', kind: 'heart', user_id: 'me' },
        { message_id: 'm1', kind: 'heart', user_id: 'x' },
        { message_id: 'm2', kind: 'fire', user_id: 'x' },
      ],
      [{ message_id: 'm1' }, { message_id: 'm1' }, { message_id: 'm3' }],
      'me',
    );
    expect(r.reactions.m1?.find((x) => x.kind === 'heart')).toMatchObject({ count: 2, mine: true });
    expect(r.reactions.m2?.find((x) => x.kind === 'fire')).toMatchObject({ count: 1, mine: false });
    expect(r.reactions.m3?.every((x) => x.count === 0)).toBe(true);
    expect(r.commentCounts).toEqual({ m1: 2, m2: 0, m3: 1 });
  });
  it('SOC-R4: 요청하지 않은 메시지의 행은 무시한다', () => {
    const r = splitMessageSocial(
      ['m1'],
      [{ message_id: 'zz', kind: 'heart', user_id: 'me' }],
      [{ message_id: 'zz' }],
      'me',
    );
    expect(Object.keys(r.reactions)).toEqual(['m1']);
    expect(r.commentCounts).toEqual({ m1: 0 });
  });
});

describe('messageSummaryOf / withMessageSummary', () => {
  const base = splitMessageSocial(['m1'], [], [], 'me');
  it('SOC-R1: 아직 못 읽었으면 undefined, 읽었는데 그 메시지가 없으면 0개 요약', () => {
    expect(messageSummaryOf(undefined, 'm1', 'me')).toBeUndefined();
    expect(messageSummaryOf(base, 'new', 'me')).toEqual(summarizeReactions([], 'me'));
    expect(messageSummaryOf(base, 'm1', 'me')).toBe(base.reactions.m1);
  });
  it('SOC-R1: 한 메시지의 요약만 바꾼 새 값을 돌려준다', () => {
    const s = summarizeReactions([{ kind: 'heart', user_id: 'me' }], 'me');
    const next = withMessageSummary(base, 'm1', s);
    expect(next?.reactions.m1).toBe(s);
    expect(next?.commentCounts).toBe(base.commentCounts);
    expect(withMessageSummary(undefined, 'm1', s)).toBeUndefined();
  });
});
