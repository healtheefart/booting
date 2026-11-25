import { createChallengeSchema } from '../create-schema';
import {
  addField,
  emptyDraft,
  eligibleMetricFields,
  moveField,
  removeField,
  setMetric,
  setType,
  toPayload,
  updateField,
  validateStep,
  type Draft,
} from './draft';

const GID = '11111111-1111-4111-8111-111111111111';
const TODAY = '2026-11-25';

const base = (over: Partial<Draft> = {}): Draft => ({ ...emptyDraft(), ...over });

describe('form-builder draft', () => {
  it('CHL-R15: 처음 값은 랭킹 꺼짐, 아이콘 없음, 제한 없음', () => {
    const d = emptyDraft();
    expect(d.ranking).toBe(false);
    expect(d.icon).toBeNull();
    expect(d.limitMode).toBe('none');
    expect(d.type).toBeNull();
  });

  describe('입력 항목 편집', () => {
    it('CHL-R3: 항목을 추가하고 순서를 위/아래로 바꾼다', () => {
      let d = base();
      d = addField(d, 'text');
      d = addField(d, 'boolean');
      d = addField(d, 'number');
      const keys = d.fields.map((f) => f.key);
      expect(new Set(keys).size).toBe(3);
      d = moveField(d, 2, -1);
      expect(d.fields.map((f) => f.kind)).toEqual(['text', 'number', 'boolean']);
      d = moveField(d, 0, -1); // 맨 위에서 위로: 그대로
      expect(d.fields.map((f) => f.kind)).toEqual(['text', 'number', 'boolean']);
      d = moveField(d, 2, 1); // 맨 아래에서 아래로: 그대로
      expect(d.fields.map((f) => f.kind)).toEqual(['text', 'number', 'boolean']);
    });

    it('CHL-R18: 항목은 5개까지만 추가된다', () => {
      let d = base();
      for (let i = 0; i < 7; i += 1) d = addField(d, 'text');
      expect(d.fields).toHaveLength(5);
      expect(new Set(d.fields.map((f) => f.key)).size).toBe(5);
    });

    it('CHL-R3: 항목을 지운 뒤 추가해도 key가 겹치지 않는다', () => {
      let d = base();
      d = addField(d, 'text');
      d = addField(d, 'text');
      d = removeField(d, 0);
      d = addField(d, 'text');
      expect(new Set(d.fields.map((f) => f.key)).size).toBe(2);
    });

    it('CHL-R4: 집계 항목을 지우면 지정이 풀린다', () => {
      let d = setType(base(), 'budget');
      d = addField(d, 'number');
      d = updateField(d, 0, { label: '금액', required: true });
      expect(d.metricKey).toBe(d.fields[0]?.key);
      d = removeField(d, 0);
      expect(d.metricKey).toBeNull();
    });

    it('CHL-R4: 숫자·필수 항목이 하나뿐이면 자동으로 집계 항목이 된다', () => {
      let d = setType(base(), 'accumulate');
      d = addField(d, 'number');
      expect(d.metricKey).toBeNull(); // 아직 필수가 아님
      d = updateField(d, 0, { required: true });
      expect(d.metricKey).toBe(d.fields[0]?.key);
      expect(eligibleMetricFields(d)).toHaveLength(1);
    });

    it('CHL-R4: 항목이 숫자·필수가 아니게 바뀌면 지정이 풀린다', () => {
      let d = setType(base(), 'budget');
      d = addField(d, 'number');
      d = updateField(d, 0, { required: true });
      d = updateField(d, 0, { required: false });
      expect(d.metricKey).toBeNull();
      d = updateField(d, 0, { required: true });
      expect(d.metricKey).not.toBeNull();
      d = updateField(d, 0, { kind: 'text' });
      expect(d.metricKey).toBeNull();
    });

    it('CHL-R4: 숫자·필수 항목이 둘 이상이면 자동으로 고르지 않는다', () => {
      let d = setType(base(), 'budget');
      d = addField(d, 'number');
      d = addField(d, 'number');
      d = updateField(d, 0, { required: true });
      d = updateField(d, 1, { required: true });
      d = { ...d, metricKey: null };
      d = updateField(d, 0, { label: '금액' });
      expect(d.metricKey).toBeNull();
    });

    it('CHL-R4: 인증형으로 바꾸면 집계 지정이 풀린다', () => {
      let d = setType(base(), 'budget');
      d = addField(d, 'number');
      d = updateField(d, 0, { required: true });
      d = setType(d, 'proof');
      expect(d.metricKey).toBeNull();
    });

    it('CHL-R3: 선택지가 아닌 형식으로 바꾸면 선택지를 비운다', () => {
      let d = addField(base(), 'select');
      d = updateField(d, 0, { options: ['a', 'b'] });
      d = updateField(d, 0, { kind: 'text' });
      expect(d.fields[0]?.options).toEqual([]);
    });

    it('CHL-R4: 집계 항목은 직접 고를 수 있고, 쓸 수 없는 항목은 고를 수 없다', () => {
      let d = setType(base(), 'budget');
      d = addField(d, 'number');
      d = addField(d, 'number');
      d = updateField(d, 0, { required: true });
      d = updateField(d, 1, { required: true });
      d = setMetric(d, d.fields[1]?.key ?? null);
      expect(d.metricKey).toBe(d.fields[1]?.key);
      d = setMetric(d, 'nope');
      expect(d.metricKey).toBeNull();
    });

    it('없는 위치는 바꾸지 않는다', () => {
      const d = addField(base(), 'text');
      expect(updateField(d, 5, { label: 'x' })).toBe(d);
      expect(removeField(d, 5)).toBe(d);
      expect(moveField(d, 5, 1)).toBe(d);
    });
  });

  describe('toPayload', () => {
    const proof = (): Draft =>
      base({ type: 'proof', title: '  헬스 30일 ', goal: '20', startOffset: 0, days: 30, icon: '💪' });

    it('CHL-R1, R2: 인증형은 goal_value, 기간은 시작일 + 일수 - 1', () => {
      const p = toPayload(proof(), GID, TODAY);
      expect(p).toMatchObject({
        group_id: GID,
        type: 'proof',
        title: '  헬스 30일 ',
        icon: '💪',
        start_date: '2026-11-25',
        end_date: '2026-12-24',
        goal_value: 20,
        budget_amount: null,
        ranking_enabled: false,
        record_limit: { mode: 'none' },
        metric_field_key: null,
      });
      expect(createChallengeSchema.safeParse(p).success).toBe(true);
    });

    it('CHL-R1: 내일 시작이면 시작일이 하루 뒤', () => {
      const p = toPayload({ ...proof(), startOffset: 1, days: 1 }, GID, TODAY);
      expect(p.start_date).toBe('2026-11-26');
      expect(p.end_date).toBe('2026-11-26');
    });

    it('CHL-R2: 예산형은 budget_amount, 누적형은 goal_value', () => {
      const b = toPayload(base({ type: 'budget', goal: '50000' }), GID, TODAY);
      expect(b.budget_amount).toBe(50000);
      expect(b.goal_value).toBeNull();
      const a = toPayload(base({ type: 'accumulate', goal: '100.5' }), GID, TODAY);
      expect(a.goal_value).toBe(100.5);
      expect(a.budget_amount).toBeNull();
    });

    it('숫자가 아닌 목표는 null이 된다(타입별 문구로 거절)', () => {
      expect(toPayload(base({ type: 'proof', goal: '' }), GID, TODAY).goal_value).toBeNull();
      expect(toPayload(base({ type: 'proof', goal: 'abc' }), GID, TODAY).goal_value).toBeNull();
    });

    it('CHL-R3: 항목은 형식에 맞게 만든다(선택지는 select만, 단위는 number만, 빈 값 제거)', () => {
      let d = base({ type: 'proof', goal: '3' });
      d = addField(d, 'select');
      d = updateField(d, 0, { label: ' 메뉴 ', options: [' 커피 ', '', '차'], required: true });
      d = addField(d, 'number');
      d = updateField(d, 1, { label: '금액', unit: ' 원 ' });
      d = addField(d, 'text');
      d = updateField(d, 2, { label: '메모', unit: '무시' });
      const p = toPayload(d, GID, TODAY);
      expect(p.fields[0]).toMatchObject({ kind: 'select', label: ' 메뉴 ', options: ['커피', '차'], required: true });
      expect(p.fields[0]?.unit).toBeNull();
      expect(p.fields[1]).toMatchObject({ kind: 'number', unit: '원', options: null });
      expect(p.fields[2]).toMatchObject({ kind: 'text', unit: null, options: null });
    });

    it('CHL-R5: 기록 제한 값을 만든다', () => {
      expect(toPayload(base({ limitMode: 'per_day', limitValue: '3' }), GID, TODAY).record_limit).toEqual({
        mode: 'per_day',
        value: 3,
      });
      expect(toPayload(base({ limitMode: 'interval', limitValue: '2' }), GID, TODAY).record_limit).toEqual({
        mode: 'interval',
        value: 2,
      });
      expect(toPayload(base({ limitMode: 'none', limitValue: '9' }), GID, TODAY).record_limit).toEqual({
        mode: 'none',
      });
    });

    it('CHL-R14, R15: 아이콘이 없으면 null, 랭킹 켜기를 보낸다', () => {
      const p = toPayload(base({ type: 'proof', goal: '1', icon: null, ranking: true }), GID, TODAY);
      expect(p.icon).toBeNull();
      expect(p.ranking_enabled).toBe(true);
    });
  });

  describe('validateStep', () => {
    const ok = (over: Partial<Draft> = {}): Draft =>
      base({ type: 'proof', title: '헬스', goal: '10', days: 10, ...over });

    it('CHL-R2: 1단계는 타입을 골라야 넘어간다', () => {
      expect(validateStep(base(), 1, GID, TODAY)).toContain('종류');
      expect(validateStep(ok(), 1, GID, TODAY)).toBeNull();
    });

    it('CHL-R1: 2단계는 제목 1~20자와 목표를 검사한다', () => {
      expect(validateStep(ok({ title: '   ' }), 2, GID, TODAY)).toBe('제목을 입력해 주세요');
      expect(validateStep(ok({ title: '가'.repeat(21) }), 2, GID, TODAY)).toBe('제목은 1~20자로 정해 주세요');
      expect(validateStep(ok({ title: '가'.repeat(20) }), 2, GID, TODAY)).toBeNull();
      expect(validateStep(ok({ goal: '0' }), 2, GID, TODAY)).toContain('1 이상');
      expect(validateStep(ok({ goal: '1.5' }), 2, GID, TODAY)).toContain('1 이상');
      expect(validateStep(setType(ok({ goal: '0' }), 'budget'), 2, GID, TODAY)).toContain('예산');
      expect(validateStep(setType(ok({ goal: '' }), 'accumulate'), 2, GID, TODAY)).toContain('목표치');
    });

    it('CHL-R14: 허용되지 않는 아이콘은 2단계에서 막는다', () => {
      expect(validateStep(ok({ icon: '🥲' }), 2, GID, TODAY)).toContain('이모지');
      expect(validateStep(ok({ icon: '💪' }), 2, GID, TODAY)).toBeNull();
    });

    it('CHL-R1: 일수가 1보다 작으면 2단계에서 막는다', () => {
      expect(validateStep(ok({ days: 0 }), 2, GID, TODAY)).toContain('기간');
    });

    it('CHL-R4: 예산형은 숫자·필수 항목이 없으면 3단계를 못 넘고 숫자 항목 추가를 안내한다', () => {
      const d = setType(ok({ goal: '5000' }), 'budget');
      expect(validateStep(d, 3, GID, TODAY)).toContain('숫자 항목');
      const withText = addField(d, 'text');
      expect(validateStep(withText, 3, GID, TODAY)).toContain('숫자 항목');
    });

    it('CHL-R4: 숫자·필수 항목이 둘이고 고르지 않았으면 고르라고 안내한다', () => {
      let d = setType(ok({ goal: '5000' }), 'budget');
      d = addField(d, 'number');
      d = addField(d, 'number');
      d = updateField(d, 0, { label: '금액', required: true });
      d = updateField(d, 1, { label: '횟수', required: true });
      d = { ...d, metricKey: null };
      expect(validateStep(d, 3, GID, TODAY)).toContain('고르');
      d = { ...d, metricKey: d.fields[0]?.key ?? null };
      expect(validateStep(d, 3, GID, TODAY)).toBeNull();
    });

    it('CHL-R3, R18: 항목 이름과 선택지를 3단계에서 검사한다', () => {
      let d = addField(ok(), 'text');
      expect(validateStep(d, 3, GID, TODAY)).toContain('이름');
      d = updateField(d, 0, { label: '메모' });
      expect(validateStep(d, 3, GID, TODAY)).toBeNull();
      d = addField(d, 'select');
      d = updateField(d, 1, { label: '메뉴' });
      expect(validateStep(d, 3, GID, TODAY)).toContain('선택지');
      d = updateField(d, 1, { options: ['a', 'a'] });
      expect(validateStep(d, 3, GID, TODAY)).toContain('같은 선택지');
      d = updateField(d, 1, { options: ['a', 'b'] });
      expect(validateStep(d, 3, GID, TODAY)).toBeNull();
    });

    it('CHL-R5, R18: 기록 제한 범위를 4단계에서 검사한다', () => {
      expect(validateStep(ok({ limitMode: 'none' }), 4, GID, TODAY)).toBeNull();
      expect(validateStep(ok({ limitMode: 'per_day', limitValue: '' }), 4, GID, TODAY)).toContain('하루');
      expect(validateStep(ok({ limitMode: 'per_day', limitValue: '31' }), 4, GID, TODAY)).toContain('1~30');
      expect(validateStep(ok({ limitMode: 'per_day', limitValue: '30' }), 4, GID, TODAY)).toBeNull();
      expect(validateStep(ok({ limitMode: 'interval', limitValue: '0' }), 4, GID, TODAY)).toContain('1~24');
      expect(validateStep(ok({ limitMode: 'interval', limitValue: '2.5' }), 4, GID, TODAY)).toContain('1~24');
      expect(validateStep(ok({ limitMode: 'interval', limitValue: '24' }), 4, GID, TODAY)).toBeNull();
    });

    it('5단계(확인)는 앞 단계 오류를 모두 다시 검사한다', () => {
      expect(validateStep(ok(), 5, GID, TODAY)).toBeNull();
      expect(validateStep(ok({ title: '' }), 5, GID, TODAY)).toBe('제목을 입력해 주세요');
      expect(validateStep(base(), 5, GID, TODAY)).toContain('종류');
    });

    it('종류를 아직 안 골랐으면 2~4단계는 막지 않는다(1단계가 먼저 막는다)', () => {
      expect(validateStep(base({ title: '' }), 2, GID, TODAY)).toBeNull();
    });

    it('그룹이 올바르지 않으면 확인 단계에서 막는다', () => {
      expect(validateStep(ok(), 5, 'bad', TODAY)).not.toBeNull();
    });

    it('앞 단계 오류가 있어도 지금 단계의 오류만 알려 준다', () => {
      expect(validateStep(ok({ title: '' }), 4, GID, TODAY)).toBeNull();
    });
  });
});
