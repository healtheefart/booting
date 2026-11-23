import type { ChallengeField } from '../types';

import { buildZodSchema } from './build-zod-schema';

const field = (f: Partial<ChallengeField> & Pick<ChallengeField, 'key' | 'kind'>): ChallengeField => ({
  label: f.key,
  unit: null,
  options: null,
  required: true,
  sort_order: 0,
  ...f,
});

const amount = field({ key: 'amount', kind: 'number', unit: '원' });
const memo = field({ key: 'memo', kind: 'text', required: false });
const menu = field({ key: 'menu', kind: 'select', options: ['커피', '빵'] });
const done = field({ key: 'done', kind: 'boolean' });

describe('buildZodSchema', () => {
  const schema = buildZodSchema([amount, memo, menu, done]);

  it('REC-R5: 형식에 맞는 값을 통과시키고 숫자는 number로 바꾼다', () => {
    expect(schema.parse({ amount: '4500', memo: '아메리카노', menu: '커피', done: true })).toEqual({
      amount: 4500,
      memo: '아메리카노',
      menu: '커피',
      done: true,
    });
  });

  it('REC-R5: 필수 숫자 항목이 비었으면 거부', () => {
    const r = schema.safeParse({ amount: '', menu: '커피', done: false });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path).toEqual(['amount']);
    expect(r.error?.issues[0]?.message).toBe('필수 항목이에요');
    expect(schema.safeParse({ menu: '커피', done: false }).success).toBe(false);
  });

  it('REC-R5: 숫자가 아니면 거부', () => {
    const r = schema.safeParse({ amount: 'abc', menu: '커피', done: false });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe('숫자를 입력해 주세요');
  });

  it('REC-R5: 선택지 밖 값은 거부', () => {
    const r = schema.safeParse({ amount: 1, menu: '라면', done: false });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path).toEqual(['menu']);
    expect(r.error?.issues[0]?.message).toBe('목록에서 골라 주세요');
  });

  it('REC-R5: 선택 항목은 비워도 되고, 빈 문자열은 값에서 뺀다', () => {
    expect(schema.parse({ amount: 1, memo: '', menu: '빵', done: false })).toEqual({
      amount: 1,
      menu: '빵',
      done: false,
    });
    expect(schema.parse({ amount: 1, menu: '빵', done: false })).toEqual({ amount: 1, menu: '빵', done: false });
  });

  it('REC-R5: 필수 예/아니오 항목이 없으면 거부', () => {
    expect(schema.safeParse({ amount: 1, menu: '빵' }).success).toBe(false);
  });

  it('REC-R5: 선택 숫자 항목은 비우면 빠지고 값이 있으면 검사한다', () => {
    const s = buildZodSchema([field({ key: 'km', kind: 'number', required: false })]);
    expect(s.parse({ km: '' })).toEqual({});
    expect(s.parse({ km: '3.5' })).toEqual({ km: 3.5 });
    expect(s.safeParse({ km: 'x' }).success).toBe(false);
  });

  it('REC-R5: 필수 텍스트는 공백만 있으면 거부', () => {
    const s = buildZodSchema([field({ key: 't', kind: 'text' })]);
    expect(s.safeParse({ t: '   ' }).success).toBe(false);
    expect(s.parse({ t: ' 커피 ' })).toEqual({ t: '커피' });
  });

  it('CHL-R18: 짧은 텍스트는 100자까지', () => {
    const s = buildZodSchema([field({ key: 't', kind: 'text' })]);
    expect(s.safeParse({ t: '가'.repeat(100) }).success).toBe(true);
    const r = s.safeParse({ t: '가'.repeat(101) });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe('100자까지 쓸 수 있어요');
  });

  it('CHL-R18: 예산형 집계 항목은 0 이상만(nonNegativeKey)', () => {
    const s = buildZodSchema([amount], { nonNegativeKey: 'amount' });
    expect(s.safeParse({ amount: 0 }).success).toBe(true);
    const r = s.safeParse({ amount: -1 });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe('0 이상으로 입력해 주세요');
  });

  it('CHL-R18: nonNegativeKey가 아니면 음수도 허용(누적형 등)', () => {
    expect(buildZodSchema([amount]).safeParse({ amount: -1 }).success).toBe(true);
  });

  it('REC-R7: 정의에 없는 key는 결과에서 뺀다', () => {
    expect(buildZodSchema([amount]).parse({ amount: 1, extra: 'x' })).toEqual({ amount: 1 });
  });

  it('REC-R5: 숫자 Infinity는 거부', () => {
    expect(buildZodSchema([amount]).safeParse({ amount: 'Infinity' }).success).toBe(false);
  });

  it('REC-R5: 항목이 없으면 빈 객체', () => {
    expect(buildZodSchema([]).parse({})).toEqual({});
  });
});
