import type { ChallengeField } from '@/src/features/challenges';

// 금액 빠른 입력(REC-R20): 단위가 정확히 "원"인 숫자 항목에만 [+1만][+5천][+1천][지우기]를 둔다.
// 입력란 값은 문자열(쉼표 없는 숫자, 폼 검증이 Number()로 읽는다)이라 결과도 같은 형식으로 돌려준다.

/** 더하기 버튼 금액(보이는 순서). */
export const AMOUNT_STEPS = [10000, 5000, 1000] as const;
export type AmountStep = (typeof AMOUNT_STEPS)[number];

/** 단위가 정확히 "원"인 숫자 항목인가. */
export const isAmountField = (field: Pick<ChallengeField, 'kind' | 'unit'>): boolean =>
  field.kind === 'number' && field.unit === '원';

/** 지금 값에 금액을 더한 입력란 문자열. 빈 값·숫자 아님은 0으로 본다. */
export function addAmount(current: unknown, add: number): string {
  const n = typeof current === 'number' ? current : typeof current === 'string' ? Number(current.trim()) : NaN;
  const base = Number.isFinite(n) ? n : 0;
  return String(base + add);
}
