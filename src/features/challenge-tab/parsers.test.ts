import { parseCardRows } from './parsers';
import { cardRow } from './test-row';

describe('parseCardRows', () => {
  it('GRP-R24: 1대1 방 챌린지는 group_name이 null이어도 읽는다', () => {
    const [parsed] = parseCardRows([cardRow({ group_name: null })]);
    expect(parsed?.group_name).toBeNull();
  });

  it('CTAB-R3: 서버 행을 카드 행으로 읽는다', () => {
    const row = cardRow({
      record_limit: { mode: 'per_day', value: 3 },
      today_records: [{ id: 'r1', captured_at: '2026-11-25T01:00:00Z', day_key: '2026-11-25' }],
    });
    expect(parseCardRows([row])).toEqual([row]);
  });

  it('CTAB-R3: 기록 제한이 none이고 value가 null이어도 읽는다', () => {
    const [parsed] = parseCardRows([{ ...cardRow(), record_limit: { mode: 'none', value: null } }]);
    expect(parsed?.record_limit.mode).toBe('none');
  });

  it('CTAB-R3: null 허용 열(내 제목, 아이콘, 진행률)을 그대로 둔다', () => {
    const [parsed] = parseCardRows([cardRow({ custom_title: null, icon: null, rate: null, today_amount: null })]);
    expect(parsed?.custom_title).toBeNull();
    expect(parsed?.rate).toBeNull();
  });

  it('CTAB-R3: 집계 항목 단위(unit)를 읽는다', () => {
    const [parsed] = parseCardRows([cardRow({ type: 'accumulate', unit: 'km' })]);
    expect(parsed?.unit).toBe('km');
  });

  it('CTAB-R2: null이면 빈 목록', () => {
    expect(parseCardRows(null)).toEqual([]);
  });

  it('CTAB-R3: 모양이 틀린 응답은 던진다', () => {
    expect(() => parseCardRows([{ challenge_id: 1 }])).toThrow();
    expect(() => parseCardRows([cardRow({ type: 'x' as never })])).toThrow();
  });
});
