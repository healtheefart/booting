import { challengeStrings, typeNames } from './strings';

// 값이 들어가는 문구(함수)를 모두 불러서, 비지 않고 넣은 값이 들어가는지 확인한다.
function collect(node: unknown, path: string, out: [string, (...a: never[]) => unknown][]): void {
  if (typeof node === 'function') out.push([path, node as (...a: never[]) => unknown]);
  else if (node !== null && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) collect(v, `${path}.${k}`, out);
  }
}

describe('challengeStrings', () => {
  it('CHL-R1~R17: 값이 들어가는 문구는 모두 값을 넣어 문장을 만든다', () => {
    const fns: [string, (...a: never[]) => unknown][] = [];
    collect(challengeStrings, 'challengeStrings', fns);
    expect(fns.length).toBeGreaterThan(20);
    for (const [path, fn] of fns) {
      const text = (fn as (...a: unknown[]) => unknown)('값', 2, 3, 4);
      expect(typeof text).toBe('string');
      expect((text as string).length).toBeGreaterThan(0);
      expect([path, (text as string).includes('undefined')]).toEqual([path, false]);
    }
  });

  it('CHL-R2: 종류 이름', () => {
    expect(typeNames).toEqual({ proof: '인증형', budget: '예산형', accumulate: '누적형' });
  });

  it('CHL-R17: 끝난 챌린지 머리말 문구', () => {
    expect(challengeStrings.detail.ended).toBe('끝난 챌린지예요');
  });

  it('CHL-R3, R18: 단계와 입력 항목 문구가 한도를 말한다', () => {
    expect(challengeStrings.wizard.stepTitles).toHaveLength(5);
    expect(challengeStrings.wizard.stepOf(2, 5)).toBe('2/5단계');
    expect(challengeStrings.wizard.fieldsFull).toContain('5개');
    expect(challengeStrings.wizard.optionsLabel).toContain('1~10');
  });

  it('CHL-R4: 예산형·누적형 3단계 설명은 숫자 항목 필수를 알림, 인증형은 그대로', () => {
    const intro = challengeStrings.wizard.fieldsIntro;
    expect(intro.proof).toBe('기록할 때 함께 적을 항목이에요. 없어도 괜찮아요(최대 5개).');
    for (const type of ['budget', 'accumulate'] as const) {
      expect(intro[type]).toBe('기록할 때 함께 적을 항목이에요. 합산할 숫자 항목이 하나 꼭 있어야 해요(최대 5개).');
    }
  });

  it('C-011·C-012: 참여자 줄 오늘 버튼 글자는 접두 없이 기록 전 / 영상 보기 · N번', () => {
    expect(challengeStrings.detail.todayNone).toBe('오늘 아직 기록 전');
    expect(challengeStrings.detail.todayCount(2)).toBe('오늘 영상 보기 · 2번');
    expect('todayCard' in challengeStrings.detail).toBe(false);
  });
});
