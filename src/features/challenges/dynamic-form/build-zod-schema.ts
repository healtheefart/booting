import { z } from 'zod';

import type { ChallengeField } from '../types';

// 기록 입력 폼의 zod 스키마를 `challenge_fields`로 만든다(REC-R5, CHL-R18, 05-records 설계).
// 앱 검증은 편의용이고 같은 규칙을 DB 트리거가 다시 검사한다(REC-R7).
//   number  → 숫자(문자열 입력도 숫자로 바꿈), 비었으면 없음으로 본다
//   text    → 앞뒤 공백 제거, 100자까지
//   select  → 선택지 가운데 하나
//   boolean → 예/아니오
// 필수가 아니면 비워도 되고, 빈 값은 결과에서 빠진다. 정의에 없는 key도 결과에서 빠진다.

export const FORM_MESSAGES = {
  required: '필수 항목이에요',
  notNumber: '숫자를 입력해 주세요',
  nonNegative: '0 이상으로 입력해 주세요',
  textMax: '100자까지 쓸 수 있어요',
  notOption: '목록에서 골라 주세요',
} as const;

export const TEXT_MAX_LENGTH = 100;

const isBlank = (v: unknown): boolean => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');

const blankToUndefined = (v: unknown): unknown => (isBlank(v) ? undefined : v);

const toNumber = (v: unknown): unknown => {
  if (isBlank(v)) return undefined;
  return typeof v === 'string' ? Number(v.trim()) : v;
};

const errorFor =
  (otherwise: string) =>
  (issue: { input?: unknown }): string =>
    issue.input === undefined ? FORM_MESSAGES.required : otherwise;

function baseSchema(f: ChallengeField, nonNegative: boolean): z.ZodType {
  switch (f.kind) {
    case 'number': {
      const n = z.number({ error: errorFor(FORM_MESSAGES.notNumber) });
      return nonNegative ? n.min(0, FORM_MESSAGES.nonNegative) : n;
    }
    case 'text':
      return z
        .string({ error: errorFor(FORM_MESSAGES.required) })
        .trim()
        .min(1, FORM_MESSAGES.required)
        .refine((s) => [...s].length <= TEXT_MAX_LENGTH, FORM_MESSAGES.textMax);
    case 'select': {
      const [first, ...rest] = f.options ?? [];
      if (first === undefined) return z.never({ error: FORM_MESSAGES.notOption });
      return z.enum([first, ...rest], { error: errorFor(FORM_MESSAGES.notOption) });
    }
    case 'boolean':
      return z.boolean({ error: FORM_MESSAGES.required });
  }
}

export function buildZodSchema(
  fields: ChallengeField[],
  opts: { nonNegativeKey?: string } = {},
): z.ZodObject<Record<string, z.ZodType>> {
  const shape: Record<string, z.ZodType> = {};
  for (const f of fields) {
    const base = baseSchema(f, f.key === opts.nonNegativeKey);
    const normalize = f.kind === 'number' ? toNumber : blankToUndefined;
    shape[f.key] = z.preprocess(normalize, f.required ? base : base.optional());
  }
  return z.object(shape);
}
