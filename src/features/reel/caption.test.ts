import type { ChallengeField } from '@/src/features/challenges';

import { captionParts, fitRect, formatOverlay } from './caption';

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

describe('captionParts', () => {
  it("REEL-R4: time은 KST HH:mm, memo는 trim 뒤 비면 null, valuesLine은 sort_order 순 ' · '로 잇고 값이 없으면 null", () => {
    const clip = {
      captured_at: '2026-11-22T23:12:30Z',
      values: { amount: 4500, menu: '커피' },
      memo: '  오늘도 완주  ',
    };
    expect(captionParts(clip, fields)).toEqual({
      time: '08:12',
      memo: '오늘도 완주',
      valuesLine: '₩4,500 · 커피',
      topText: null,
    });
    // 3:59 KST(UTC 18:59)는 그대로 03:59
    expect(captionParts({ captured_at: '2026-11-22T18:59:00Z', values: {} }, fields).time).toBe('03:59');
    // 공백뿐인 메모·없는 메모·null 메모는 null, 값이 하나도 없으면 valuesLine null
    const empty = { captured_at: '2026-11-22T19:00:00Z', values: { menu: '', other: 'x' } };
    expect(captionParts({ ...empty, memo: '   ' }, fields)).toEqual({
      time: '04:00',
      memo: null,
      valuesLine: null,
      topText: null,
    });
    expect(captionParts(empty, fields).memo).toBeNull();
    expect(captionParts({ ...empty, memo: null }, fields).memo).toBeNull();
    // 위쪽 글(topText)도 trim 뒤 비면 null
    expect(captionParts(empty, fields, '  뭐 먹었어?  ').topText).toBe('뭐 먹었어?');
    expect(captionParts(empty, fields, '  ').topText).toBeNull();
    expect(captionParts(empty, fields, null).topText).toBeNull();
    // 값 형식은 formatOverlay와 같다(시각 뒤 ' · '로 이은 것)
    expect([captionParts(clip, fields).time, captionParts(clip, fields).valuesLine].join(' · ')).toBe(
      formatOverlay(clip, fields),
    );
  });

  it('REEL-R4: fitRect는 16:9 영상이 contain으로 들어가는 가운데 사각형', () => {
    // 꼭 맞는 칸
    expect(fitRect(1280, 720)).toEqual({ x: 0, y: 0, width: 1280, height: 720 });
    // 정사각형 칸: 가로를 꽉 채우고 위아래 가운데
    expect(fitRect(360, 360)).toEqual({ x: 0, y: 78.75, width: 360, height: 202.5 });
    // 더 넓은 칸: 세로를 꽉 채우고 좌우 가운데
    expect(fitRect(1000, 360)).toEqual({ x: 180, y: 0, width: 640, height: 360 });
    // 0 이하면 0 크기
    expect(fitRect(0, 360)).toEqual({ x: 0, y: 0, width: 0, height: 0 });
    expect(fitRect(360, -1)).toEqual({ x: 0, y: 0, width: 0, height: 0 });
  });
});
