import { createPlayerQueue } from '../player-queue';
import { dayNav, groupMemberDays, parseMemberDayRows, stepDay, toReelClips, type MemberDayRow } from './queries';

const row = (over: Partial<MemberDayRow>): MemberDayRow => ({
  user_id: 'u1',
  display_name: '엄마',
  left: false,
  record_id: null,
  challenge_id: null,
  challenge_title: null,
  challenge_icon: null,
  video_path: null,
  thumb_path: null,
  captured_at: null,
  memo: null,
  values: null,
  fields: null,
  ...over,
});

const rec = (userId: string, id: string, at: string, over: Partial<MemberDayRow> = {}) =>
  row({
    user_id: userId,
    record_id: id,
    challenge_id: 'c1',
    challenge_title: '아침 운동',
    video_path: `g/${id}.mp4`,
    thumb_path: `g/${id}.jpg`,
    captured_at: at,
    values: {},
    fields: [],
    ...over,
  });

describe('member-day queries', () => {
  it('REEL-R16: 기록 있는 사람이 최근 순으로 위, 없는 사람은 아래', () => {
    const days = groupMemberDays([
      row({ user_id: 'none-a', display_name: '가' }),
      rec('early', 'r1', '2026-12-05T00:00:00Z'),
      rec('late', 'r2', '2026-12-05T01:00:00Z'),
      rec('early', 'r3', '2026-12-04T23:00:00Z'),
      row({ user_id: 'none-b', display_name: '나' }),
    ]);
    expect(days.map((d) => d.userId)).toEqual(['late', 'early', 'none-a', 'none-b']);
    // 한 사람 안은 찍은 시각 오름차순
    expect(days[1]?.clips.map((c) => c.recordId)).toEqual(['r3', 'r1']);
    expect(days[2]?.clips).toEqual([]);
  });

  it('REEL-R16: 이름은 나간 사람에 "(나감)"을 붙이고 모르면 대체 이름', () => {
    const days = groupMemberDays([
      rec('a', 'r1', '2026-12-05T00:00:00Z', { display_name: '아빠', left: true }),
      row({ user_id: 'b', display_name: null }),
    ]);
    expect(days.map((d) => [d.name, d.left])).toEqual([
      ['아빠 (나감)', true],
      ['알 수 없는 사용자', false],
    ]);
  });

  it('REEL-R16: 보관 기간이 지난 클립은 건너뛰고 차례만 표시', () => {
    const [day] = groupMemberDays([
      rec('a', 'r1', '2026-12-05T00:00:00Z', { video_path: null }),
      rec('a', 'r2', '2026-12-05T00:01:00Z'),
    ]);
    const clips = toReelClips(day?.clips ?? []);
    expect(clips.map((c) => c.video_expired)).toEqual([true, false]);
    const queue = createPlayerQueue(clips);
    expect(queue.current()).toMatchObject({ kind: 'notice', index: 0, message: '보관 기간이 지난 영상' });
    expect(queue.onEnded()).toMatchObject({ kind: 'play', index: 1 });
  });

  it('REEL-R16: 날짜는 오늘보다 뒤로 못 가고 시작일(챌린지)·만든 날(그룹)보다 앞으로 못 감', () => {
    const bounds = { today: '2026-12-05', min: '2026-12-03' };
    expect(dayNav('2026-12-05', bounds)).toEqual({ canPrev: true, canNext: false });
    expect(dayNav('2026-12-03', bounds)).toEqual({ canPrev: false, canNext: true });
    expect(stepDay('2026-12-05', 1, bounds)).toBe('2026-12-05');
    expect(stepDay('2026-12-04', -1, bounds)).toBe('2026-12-03');
    expect(stepDay('2026-12-03', -1, bounds)).toBe('2026-12-03');
    // 아직 시작하지 않은 챌린지(시작일이 오늘보다 뒤)는 오늘에 머문다
    const upcoming = { today: '2026-12-05', min: '2026-12-09' };
    expect(dayNav('2026-12-05', upcoming)).toEqual({ canPrev: false, canNext: false });
  });

  it('행 모양이 다르면 던진다', () => {
    expect(() => parseMemberDayRows([{ user_id: 1 }])).toThrow();
    expect(parseMemberDayRows(null)).toEqual([]);
  });
});
