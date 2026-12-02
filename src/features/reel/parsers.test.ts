import { isDayKey, parseFieldRows, parseReelClips } from './parsers';

const clip = {
  record_id: 'r1',
  video_path: 'g/c/r1.mp4',
  thumb_path: 'g/c/r1.jpg',
  duration_ms: 3000,
  captured_at: '2026-11-25T01:00:00Z',
  values: { amount: 4500 },
  video_expired: false,
};

describe('reel parsers', () => {
  it('REEL-R1: day_reel 행을 읽는다', () => {
    expect(parseReelClips([clip])).toEqual([{ ...clip, memo: null }]);
    expect(parseReelClips(null)).toEqual([]);
  });

  it('REEL-R4: 클립의 메모를 읽고, 없거나 문자열이 아니면 null(옛 응답 호환)', () => {
    expect(parseReelClips([{ ...clip, memo: '오늘도 완주' }])[0]?.memo).toBe('오늘도 완주');
    expect(parseReelClips([{ ...clip, memo: null }])[0]?.memo).toBeNull();
    expect(parseReelClips([clip])[0]?.memo).toBeNull();
    expect(parseReelClips([{ ...clip, memo: 3 }])[0]?.memo).toBeNull();
  });

  it('REEL-R11: 만료된 클립은 video_path가 null', () => {
    const [c] = parseReelClips([{ ...clip, video_path: null, video_expired: true }]);
    expect(c?.video_expired).toBe(true);
    expect(c?.video_path).toBeNull();
  });

  it('REEL-R1: 모양이 틀린 응답은 던진다', () => {
    expect(() => parseReelClips([{ record_id: 1 }])).toThrow();
  });

  it('REEL-R4: 입력 항목 행을 sort_order대로 읽는다', () => {
    const rows = [
      { key: 'b', label: 'B', kind: 'text', unit: null, options: null, required: false, sort_order: 1 },
      { key: 'a', label: 'A', kind: 'number', unit: '원', options: null, required: true, sort_order: 0 },
    ];
    expect(parseFieldRows(rows).map((f) => f.key)).toEqual(['a', 'b']);
  });

  it('REEL-R1: day는 YYYY-MM-DD 형식이어야 한다', () => {
    expect(isDayKey('2026-11-25')).toBe(true);
    expect(isDayKey('2026-13-01')).toBe(false);
    expect(isDayKey('11/25')).toBe(false);
    expect(isDayKey('2026-02-30')).toBe(false);
  });
});
