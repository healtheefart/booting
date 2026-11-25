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

  it('CHL-R17: 끝난 챌린지 문구는 기록 버튼과 상세 머리말이 같다', () => {
    expect(challengeStrings.detail.recordEnded).toBe('끝난 챌린지예요');
    expect(challengeStrings.detail.ended).toBe('끝난 챌린지예요');
  });

  it('CHL-R3, R18: 단계와 입력 항목 문구가 한도를 말한다', () => {
    expect(challengeStrings.wizard.stepTitles).toHaveLength(5);
    expect(challengeStrings.wizard.stepOf(2, 5)).toBe('2/5단계');
    expect(challengeStrings.wizard.fieldsFull).toContain('5개');
    expect(challengeStrings.wizard.optionsLabel).toContain('1~10');
  });
});
