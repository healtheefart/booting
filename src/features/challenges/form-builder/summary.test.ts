import { addField, emptyDraft, setType, updateField, type Draft } from './draft';
import { limitLabel, monthDay, summaryLines } from './summary';

const TODAY = '2026-11-25';
const base = (over: Partial<Draft> = {}): Draft => ({ ...emptyDraft(), ...over });
const value = (lines: { label: string; value: string }[], label: string) => lines.find((l) => l.label === label)?.value;

describe('form-builder summary', () => {
  it('날짜는 월/일로 줄여 보여 준다', () => {
    expect(monthDay('2026-11-05')).toBe('11/5');
  });

  it('CHL-R5: 기록 제한을 쉬운 말로 보여 준다', () => {
    expect(limitLabel(base())).toBe('제한 없음');
    expect(limitLabel(base({ limitMode: 'per_day', limitValue: '3' }))).toBe('하루 3회');
    expect(limitLabel(base({ limitMode: 'interval', limitValue: '2' }))).toBe('2시간 간격');
  });

  it('CHL-R1, R2: 인증형 요약(제목, 아이콘, 기간, 목표 횟수)', () => {
    const lines = summaryLines(base({ type: 'proof', title: '헬스', icon: '💪', goal: '20', days: 30 }), TODAY);
    expect(value(lines, '종류')).toBe('인증형');
    expect(value(lines, '제목')).toBe('💪 헬스');
    expect(lines.find((l) => l.label === '제목')?.icon).toBe('💪');
    expect(value(lines, '기간')).toBe('11/25 ~ 12/24 (30일)');
    expect(value(lines, '목표')).toBe('20회');
    expect(value(lines, '입력 항목')).toBe('없음');
    expect(value(lines, '기록 제한')).toBe('제한 없음');
    expect(value(lines, '랭킹 보기')).toBe('끔');
  });

  it('CHL-R2: 예산형은 원 단위 예산, 누적형은 집계 항목 단위가 붙은 목표치', () => {
    let b = setType(base({ type: 'budget', title: '커피', goal: '50000', days: 7, startOffset: 1 }), 'budget');
    b = addField(b, 'number');
    b = updateField(b, 0, { label: '금액', required: true, unit: '원' });
    const bl = summaryLines(b, TODAY);
    expect(value(bl, '목표')).toBe('예산 ₩50,000');
    expect(value(bl, '기간')).toBe('11/26 ~ 12/2 (7일)');
    expect(value(bl, '입력 항목')).toBe('금액');

    let a = setType(base({ type: 'accumulate', title: '달리기', goal: '100' }), 'accumulate');
    a = addField(a, 'number');
    a = updateField(a, 0, { label: '거리', required: true, unit: 'km' });
    a = addField(a, 'text');
    a = updateField(a, 1, { label: '메모' });
    const al = summaryLines(a, TODAY);
    expect(value(al, '목표')).toBe('100 km');
    expect(value(al, '입력 항목')).toBe('거리, 메모');
  });

  it('CHL-R3: 이름을 안 적은 항목은 번호로, 랭킹을 켜면 켬', () => {
    const d = addField(base({ type: 'proof', title: 'a', goal: '1', ranking: true }), 'text');
    const lines = summaryLines(d, TODAY);
    expect(value(lines, '입력 항목')).toBe('항목 1');
    expect(value(lines, '랭킹 보기')).toBe('켬');
  });

  it('목표가 숫자가 아니면 빈 값으로 보여 준다', () => {
    expect(value(summaryLines(base({ type: 'proof', goal: '' }), TODAY), '목표')).toBe('-');
    expect(value(summaryLines(base({ type: null }), TODAY), '종류')).toBe('-');
  });
});
