import { createChallengeSchema } from './create-schema';

const GROUP = '3f1c2b9e-8d4a-4c1e-9b7a-2e5f6a7b8c9d';

const proof = {
  group_id: GROUP,
  type: 'proof',
  title: '헬스 30일',
  start_date: '2026-11-23',
  end_date: '2026-12-22',
  goal_value: 20,
  record_limit: { mode: 'per_day', value: 1 },
  fields: [],
};

const amountField = { key: 'amount', label: '결제금액', kind: 'number', unit: '원', required: true };
const budget = {
  group_id: GROUP,
  type: 'budget',
  title: '커피값 5만 원',
  start_date: '2026-12-01',
  end_date: '2026-12-31',
  budget_amount: 50000,
  record_limit: { mode: 'none' },
  fields: [amountField, { key: 'menu', label: '메뉴', kind: 'select', options: ['커피', '빵'], required: false }],
  metric_field_key: 'amount',
};

const accumulate = {
  ...budget,
  type: 'accumulate',
  title: '100km 달리기',
  budget_amount: undefined,
  goal_value: 100,
  fields: [{ key: 'km', label: '거리', kind: 'number', unit: 'km', required: true }],
  metric_field_key: 'km',
};

const messages = (v: unknown): string[] => {
  const r = createChallengeSchema.safeParse(v);
  return r.success ? [] : r.error.issues.map((i) => i.message);
};

describe('createChallengeSchema', () => {
  it('CHL-R1: 타입별 올바른 payload는 통과', () => {
    expect(createChallengeSchema.safeParse(proof).success).toBe(true);
    expect(createChallengeSchema.safeParse(budget).success).toBe(true);
    expect(createChallengeSchema.safeParse(accumulate).success).toBe(true);
  });

  it('CHL-R1: 제목은 앞뒤 공백을 지우고, 비었으면 거부', () => {
    expect(createChallengeSchema.parse({ ...proof, title: '  헬스  ' }).title).toBe('헬스');
    expect(messages({ ...proof, title: '   ' })).toContain('제목을 입력해 주세요');
  });

  it('CHL-R1: 제목은 공백 포함 20자까지(앞뒤 공백은 빼고 셈, 이모지는 1자)', () => {
    expect(messages({ ...proof, title: '가 '.repeat(9) + '나다' })).toEqual([]); // 20자
    expect(messages({ ...proof, title: '  ' + '가'.repeat(20) + '  ' })).toEqual([]);
    expect(messages({ ...proof, title: '💪'.repeat(20) })).toEqual([]);
    expect(messages({ ...proof, title: '가 '.repeat(10) + '나' })).toContain('제목은 1~20자로 정해 주세요');
  });

  it('CHL-R1: 종료일이 시작일보다 앞서면 거부하고 문구를 준다', () => {
    expect(messages({ ...proof, end_date: '2026-11-22' })).toContain('종료일은 시작일과 같거나 뒤여야 해요');
    expect(createChallengeSchema.safeParse({ ...proof, end_date: '2026-11-23' }).success).toBe(true);
  });

  it('CHL-R1: 날짜 형식이 틀리면 거부', () => {
    expect(createChallengeSchema.safeParse({ ...proof, start_date: '2026/11/23' }).success).toBe(false);
  });

  it('CHL-R2: 인증형은 1 이상 정수 목표 횟수가 필요', () => {
    expect(messages({ ...proof, goal_value: undefined })).toContain('목표 횟수를 1 이상 정수로 정해 주세요');
    expect(createChallengeSchema.safeParse({ ...proof, goal_value: 0 }).success).toBe(false);
    expect(createChallengeSchema.safeParse({ ...proof, goal_value: 1.5 }).success).toBe(false);
  });

  it('CHL-R2: 예산형은 0보다 큰 예산이 필요', () => {
    expect(messages({ ...budget, budget_amount: 0 })).toContain('예산은 0보다 크게 정해 주세요');
    expect(createChallengeSchema.safeParse({ ...budget, budget_amount: undefined }).success).toBe(false);
  });

  it('CHL-R2: 누적형은 0보다 큰 목표치가 필요', () => {
    expect(messages({ ...accumulate, goal_value: 0 })).toContain('목표치는 0보다 크게 정해 주세요');
    expect(createChallengeSchema.safeParse({ ...accumulate, goal_value: 0.5 }).success).toBe(true);
  });

  it('CHL-R3: 선택지 형식은 선택지 1개 이상', () => {
    const fields = [amountField, { key: 'menu', label: '메뉴', kind: 'select', options: [], required: true }];
    expect(messages({ ...budget, fields })).toContain('선택지는 1~10개로 정해 주세요');
    const noOptions = [amountField, { key: 'menu', label: '메뉴', kind: 'select', required: true }];
    expect(createChallengeSchema.safeParse({ ...budget, fields: noOptions }).success).toBe(false);
  });

  it('CHL-R4: 예산형·누적형은 집계 대상 숫자 항목이 필요', () => {
    expect(messages({ ...budget, metric_field_key: undefined })).toContain('집계할 숫자 항목을 골라 주세요');
    expect(createChallengeSchema.safeParse({ ...accumulate, metric_field_key: undefined }).success).toBe(false);
  });

  it('CHL-R4: 집계 대상은 숫자 형식의 필수 항목이어야 한다', () => {
    expect(messages({ ...budget, metric_field_key: 'menu' })).toContain('집계할 숫자 항목을 골라 주세요');
    const optionalAmount = [{ ...amountField, required: false }];
    expect(createChallengeSchema.safeParse({ ...budget, fields: optionalAmount }).success).toBe(false);
    expect(createChallengeSchema.safeParse({ ...budget, metric_field_key: 'nope' }).success).toBe(false);
  });

  it('CHL-R4: 인증형은 집계 대상 없이 저장 가능', () => {
    expect(createChallengeSchema.safeParse({ ...proof, fields: [amountField] }).success).toBe(true);
  });

  it('CHL-R5: 기록 제한 none·per_day·interval', () => {
    expect(createChallengeSchema.safeParse({ ...proof, record_limit: { mode: 'none' } }).success).toBe(true);
    expect(createChallengeSchema.safeParse({ ...proof, record_limit: { mode: 'interval', value: 3 } }).success).toBe(
      true,
    );
    expect(createChallengeSchema.safeParse({ ...proof, record_limit: { mode: 'weekly', value: 1 } }).success).toBe(
      false,
    );
  });

  it('CHL-R18: per_day 1~30, interval 1~24 정수만', () => {
    const limit = (record_limit: unknown) => createChallengeSchema.safeParse({ ...proof, record_limit }).success;
    expect(limit({ mode: 'per_day', value: 30 })).toBe(true);
    expect(limit({ mode: 'per_day', value: 31 })).toBe(false);
    expect(limit({ mode: 'per_day', value: 0 })).toBe(false);
    expect(limit({ mode: 'interval', value: 24 })).toBe(true);
    expect(limit({ mode: 'interval', value: 25 })).toBe(false);
    expect(limit({ mode: 'interval', value: 1.5 })).toBe(false);
  });

  it('CHL-R18: 입력 항목은 5개까지', () => {
    const f = (i: number) => ({ key: `f${i}`, label: `항목${i}`, kind: 'text', required: false });
    expect(createChallengeSchema.safeParse({ ...proof, fields: [1, 2, 3, 4, 5].map(f) }).success).toBe(true);
    expect(messages({ ...proof, fields: [1, 2, 3, 4, 5, 6].map(f) })).toContain('입력 항목은 5개까지 만들 수 있어요');
  });

  it('CHL-R18: 라벨은 1~20자', () => {
    const label = (l: string) =>
      createChallengeSchema.safeParse({ ...proof, fields: [{ key: 'a', label: l, kind: 'boolean', required: true }] })
        .success;
    expect(label('가'.repeat(20))).toBe(true);
    expect(label('가'.repeat(21))).toBe(false);
    expect(label('  ')).toBe(false);
  });

  it('CHL-R18: 선택지는 10개까지', () => {
    const opts = (n: number) =>
      createChallengeSchema.safeParse({
        ...proof,
        fields: [
          {
            key: 'a',
            label: '메뉴',
            kind: 'select',
            options: Array.from({ length: n }, (_, i) => `메뉴${i}`),
            required: true,
          },
        ],
      }).success;
    expect(opts(10)).toBe(true);
    expect(opts(11)).toBe(false);
  });

  it('CHL-R3: 항목 key는 겹치면 안 된다', () => {
    const dup = [amountField, { ...amountField, label: '다른 라벨' }];
    expect(createChallengeSchema.safeParse({ ...budget, fields: dup }).success).toBe(false);
  });

  it('CHL-R14: 아이콘은 비우거나 허용 목록의 이모지 1개', () => {
    expect(createChallengeSchema.safeParse({ ...proof, icon: '💪' }).success).toBe(true);
    expect(createChallengeSchema.safeParse({ ...proof, icon: null }).success).toBe(true);
    expect(messages({ ...proof, icon: '💪🏽' })).toContain('이모지 하나를 골라 주세요');
    expect(createChallengeSchema.safeParse({ ...proof, icon: 'ab' }).success).toBe(false);
  });

  it('CHL-R15: 랭킹 켜기는 선택 값이고 boolean', () => {
    expect(createChallengeSchema.safeParse({ ...proof, ranking_enabled: true }).success).toBe(true);
    expect(createChallengeSchema.safeParse({ ...proof, ranking_enabled: 'yes' }).success).toBe(false);
  });

  it('CHL-R1: 그룹 id는 uuid', () => {
    expect(createChallengeSchema.safeParse({ ...proof, group_id: 'x' }).success).toBe(false);
  });
});
