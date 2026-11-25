import { fetchRecordContext, parseMyRecordTimes, parseRecordContext } from './record-context';

const challengeRow = {
  id: 'c1',
  group_id: 'g1',
  title: '매일 운동',
  icon: '💪',
  type: 'budget',
  start_date: '2026-11-01',
  end_date: '2026-11-30',
  record_limit: { mode: 'per_day', value: 2 },
  metric_field_id: 'f1',
};
const fieldRows = [
  { id: 'f2', key: 'memo', label: '메모', kind: 'text', unit: null, options: null, required: false, sort_order: 2 },
  { id: 'f1', key: 'amount', label: '금액', kind: 'number', unit: '원', options: null, required: true, sort_order: 1 },
];

function builder(result: unknown) {
  const b: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'order', 'limit']) b[m] = () => b;
  b.maybeSingle = async () => result;
  b.then = (res: (v: unknown) => unknown) => Promise.resolve(result).then(res);
  return b;
}

function fakeClient(tables: Record<string, unknown>) {
  return { from: (t: string) => builder(tables[t]) } as never;
}

describe('parseRecordContext', () => {
  it('REC-R5: 입력 항목을 sort_order 순서로 정렬해 돌려준다', () => {
    const ctx = parseRecordContext(challengeRow, fieldRows, { custom_title: '내 운동' });
    expect(ctx.fields.map((f) => f.key)).toEqual(['amount', 'memo']);
    expect(ctx.title).toBe('내 운동');
    expect(ctx.groupId).toBe('g1');
    expect(ctx.recordLimit).toEqual({ mode: 'per_day', value: 2 });
  });

  it('REC-R5: 예산형은 집계 항목 key를 음수 불가 항목으로 알려 준다', () => {
    const ctx = parseRecordContext(challengeRow, fieldRows, { custom_title: null });
    expect(ctx.nonNegativeKey).toBe('amount');
    expect(ctx.title).toBe('매일 운동');
  });

  it('REC-R5: 예산형이 아니면 음수 제한 key가 없다', () => {
    const ctx = parseRecordContext({ ...challengeRow, type: 'accumulate' }, fieldRows, { custom_title: null });
    expect(ctx.nonNegativeKey).toBeUndefined();
  });

  it('REC-R7: 제한 없음(none) 모양도 읽는다', () => {
    const ctx = parseRecordContext({ ...challengeRow, record_limit: { mode: 'none' } }, fieldRows, {
      custom_title: null,
    });
    expect(ctx.recordLimit.mode).toBe('none');
  });

  it('REC-R7: 모양이 어긋난 응답은 던진다', () => {
    expect(() =>
      parseRecordContext({ ...challengeRow, record_limit: { mode: 'weird' } }, fieldRows, {
        custom_title: null,
      }),
    ).toThrow();
    expect(() => parseRecordContext(challengeRow, [{ id: 'x' }], { custom_title: null })).toThrow();
  });
});

describe('parseMyRecordTimes', () => {
  it('REC-R7: 내 기록의 id·촬영 시각·day_key만 읽는다', () => {
    expect(
      parseMyRecordTimes([{ id: 'r1', captured_at: '2026-11-25T01:00:00Z', day_key: '2026-11-25', extra: 1 }]),
    ).toEqual([{ id: 'r1', captured_at: '2026-11-25T01:00:00Z', day_key: '2026-11-25' }]);
  });
});

describe('fetchRecordContext', () => {
  const ok = {
    challenges: { data: challengeRow, error: null },
    challenge_fields: { data: fieldRows, error: null },
    challenge_participants: { data: { custom_title: null }, error: null },
    records: { data: [{ id: 'r1', captured_at: '2026-11-25T01:00:00Z', day_key: '2026-11-25' }], error: null },
  };

  it('REC-R5: 챌린지·입력 항목·내 제목·내 기록을 한 번에 읽는다', async () => {
    const ctx = await fetchRecordContext(fakeClient(ok), 'c1', 'u1');
    expect(ctx?.fields).toHaveLength(2);
    expect(ctx?.myRecords).toHaveLength(1);
  });

  it('CHL-R17: 챌린지가 없거나 내가 참여자가 아니면 null', async () => {
    expect(
      await fetchRecordContext(fakeClient({ ...ok, challenges: { data: null, error: null } }), 'c1', 'u1'),
    ).toBeNull();
    expect(
      await fetchRecordContext(fakeClient({ ...ok, challenge_participants: { data: null, error: null } }), 'c1', 'u1'),
    ).toBeNull();
  });

  it('REC-R5: 읽기 오류는 던진다', async () => {
    for (const t of ['challenges', 'challenge_fields', 'challenge_participants', 'records']) {
      const bad = { ...ok, [t]: { data: null, error: new Error('db') } };
      await expect(fetchRecordContext(fakeClient(bad), 'c1', 'u1')).rejects.toThrow('db');
    }
  });
});
