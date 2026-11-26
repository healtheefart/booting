import { editDraftOf, periodDays, toEditPatch, type EditDraft } from './edit-form';

const base = {
  type: 'proof' as const,
  title: '헬스 30일',
  startDate: '2026-11-01',
  endDate: '2026-11-30',
  goalValue: 20,
  budgetAmount: null,
  rankingEnabled: false,
};

describe('챌린지 수정 폼', () => {
  it('CHL-R11: 시작일~종료일을 기간(일)로 바꾼다', () => {
    expect(periodDays('2026-11-01', '2026-11-01')).toBe(1);
    expect(periodDays('2026-11-01', '2026-11-30')).toBe(30);
    expect(editDraftOf(base)).toEqual({ title: '헬스 30일', days: 30, goal: '20', ranking: false });
    expect(
      editDraftOf({ ...base, type: 'budget', goalValue: null, budgetAmount: 50000, rankingEnabled: true }),
    ).toEqual({
      title: '헬스 30일',
      days: 30,
      goal: '50000',
      ranking: true,
    });
    expect(editDraftOf({ ...base, goalValue: null }).goal).toBe('');
  });

  it('CHL-R11, R15: 인증형 patch는 goal_value·end_date·ranking_enabled를 보낸다', () => {
    const d: EditDraft = { title: '  새 제목 ', days: 40, goal: '25', ranking: true };
    expect(toEditPatch('proof', '2026-11-01', d)).toEqual({
      ok: true,
      patch: { title: '새 제목', end_date: '2026-12-10', ranking_enabled: true, goal_value: 25 },
    });
  });

  it('CHL-R11: 예산형은 budget_amount, 누적형은 goal_value', () => {
    const d: EditDraft = { title: '커피', days: 10, goal: '70000.5', ranking: false };
    expect(toEditPatch('budget', '2026-11-01', d)).toEqual({
      ok: true,
      patch: { title: '커피', end_date: '2026-11-10', ranking_enabled: false, budget_amount: 70000.5 },
    });
    expect(toEditPatch('accumulate', '2026-11-01', { ...d, goal: '100' })).toMatchObject({
      ok: true,
      patch: { goal_value: 100 },
    });
  });

  it('CHL-R11: 제목 1~20자(공백 정리 뒤)', () => {
    const d: EditDraft = { title: '   ', days: 5, goal: '3', ranking: false };
    expect(toEditPatch('proof', '2026-11-01', d)).toMatchObject({ ok: false });
    expect(toEditPatch('proof', '2026-11-01', { ...d, title: '가'.repeat(21) })).toMatchObject({ ok: false });
    expect(toEditPatch('proof', '2026-11-01', { ...d, title: '가'.repeat(20) })).toMatchObject({ ok: true });
  });

  it('CHL-R11: 기간은 1~365일 정수', () => {
    const d: EditDraft = { title: 'a', days: 0, goal: '3', ranking: false };
    expect(toEditPatch('proof', '2026-11-01', d)).toMatchObject({ ok: false });
    expect(toEditPatch('proof', '2026-11-01', { ...d, days: 366 })).toMatchObject({ ok: false });
    expect(toEditPatch('proof', '2026-11-01', { ...d, days: 1.5 })).toMatchObject({ ok: false });
    expect(toEditPatch('proof', '2026-11-01', { ...d, days: 365 })).toMatchObject({ ok: true });
  });

  it('CHL-R11: 목표는 인증형 1 이상 정수, 예산·누적형 0보다 큼, 빈 값·숫자 아님 거부', () => {
    const d: EditDraft = { title: 'a', days: 5, goal: '', ranking: false };
    expect(toEditPatch('proof', '2026-11-01', d)).toMatchObject({ ok: false });
    expect(toEditPatch('proof', '2026-11-01', { ...d, goal: '0' })).toMatchObject({ ok: false });
    expect(toEditPatch('proof', '2026-11-01', { ...d, goal: '1.5' })).toMatchObject({ ok: false });
    expect(toEditPatch('proof', '2026-11-01', { ...d, goal: 'abc' })).toMatchObject({ ok: false });
    expect(toEditPatch('budget', '2026-11-01', { ...d, goal: '0' })).toMatchObject({ ok: false });
    expect(toEditPatch('accumulate', '2026-11-01', { ...d, goal: '-1' })).toMatchObject({ ok: false });
    expect(toEditPatch('budget', '2026-11-01', { ...d, goal: 'Infinity' })).toMatchObject({ ok: false });
    expect(toEditPatch('accumulate', '2026-11-01', { ...d, goal: '0.5' })).toMatchObject({ ok: true });
  });
});
