import type { ChallengeField } from '@/src/features/challenges';

import { formatOverlay } from './overlay';

const f = (
  key: string,
  kind: ChallengeField['kind'],
  sort_order: number,
  unit: string | null = null,
): ChallengeField => ({
  key,
  label: key === 'done' ? '운동' : key,
  kind,
  unit,
  options: null,
  required: false,
  sort_order,
});

const fields = [f('menu', 'select', 2), f('amount', 'number', 1, '원')];

describe('formatOverlay', () => {
  it('REEL-R4: 오버레이 KST 시각과 단위', () => {
    const clip = { captured_at: '2026-11-22T23:12:30Z', values: { amount: 4500, menu: '커피' } };
    expect(formatOverlay(clip, fields)).toBe('08:12 · ₩4,500 · 커피');
  });

  it('REEL-R4: 값은 sort_order 순서로 놓는다', () => {
    const reversed = [f('a', 'text', 2), f('b', 'text', 1)];
    expect(formatOverlay({ captured_at: '2026-11-23T00:00:00Z', values: { a: 'A', b: 'B' } }, reversed)).toBe(
      '09:00 · B · A',
    );
  });

  it('REEL-R4: 원이 아닌 단위는 숫자 뒤에 붙인다', () => {
    const clip = { captured_at: '2026-11-23T15:05:00Z', values: { km: 12345.5 } };
    expect(formatOverlay(clip, [f('km', 'number', 1, 'km')])).toBe('00:05 · 12,345.5 km');
  });

  it('REEL-R4: 비어 있는 값과 정의에 없는 값은 빼고 시각만 남을 수 있다', () => {
    const clip = { captured_at: '2026-11-22T19:00:00Z', values: { other: 'x', menu: '' } };
    expect(formatOverlay(clip, fields)).toBe('04:00');
  });

  it('REEL-R4: 예/아니오 항목은 라벨과 예·아니오로 보여 준다', () => {
    const clip = { captured_at: '2026-11-22T19:00:00Z', values: { done: true } };
    expect(formatOverlay(clip, [f('done', 'boolean', 1)])).toBe('04:00 · 운동 예');
    expect(formatOverlay({ ...clip, values: { done: false } }, [f('done', 'boolean', 1)])).toBe('04:00 · 운동 아니오');
  });
});
