import { reportEach, subjectTargets } from './report-each';

describe('reportEach', () => {
  it('SOC-R5: 하루 영상 신고는 그날 클립(record) 전부를 같은 사유로 하나씩 신고한다', async () => {
    const sent: string[] = [];
    const r = await reportEach(subjectTargets({ type: 'record', ids: ['r1', 'r2', 'r3'] }), async (t) => {
      sent.push(`${t.type}:${t.id}`);
    });
    expect(sent).toEqual(['record:r1', 'record:r2', 'record:r3']);
    expect(r).toEqual({ done: ['r1', 'r2', 'r3'], failed: [] });
  });

  it('SOC-R5: 일부가 실패해도 나머지를 끝까지 신고하고 성공·실패를 나눠 돌려준다', async () => {
    const sent: string[] = [];
    const r = await reportEach(subjectTargets({ type: 'record', ids: ['r1', 'r2', 'r3'] }), async (t) => {
      sent.push(t.id);
      if (t.id === 'r2') throw new Error('network');
    });
    expect(sent).toEqual(['r1', 'r2', 'r3']);
    expect(r).toEqual({ done: ['r1', 'r3'], failed: ['r2'] });
  });

  it('SOC-R5: 한 건 대상(메시지·댓글·사용자)은 그 한 건만 신고한다', () => {
    expect(subjectTargets({ type: 'user', id: 'u1' })).toEqual([{ type: 'user', id: 'u1' }]);
    expect(subjectTargets({ type: 'record', ids: [] })).toEqual([]);
  });
});
