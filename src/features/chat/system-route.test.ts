import type { ChatMessage } from './message-cache';
import { isSystemOpenable, systemMessageRoute } from './system-route';

const C = '11111111-1111-4111-8111-111111111111';
const U = '22222222-2222-4222-8222-222222222222';
const R = '33333333-3333-4333-8333-333333333333';

const sys = (ref_type: string | null, ref_id: string | null): ChatMessage => ({
  id: 'm',
  group_id: 'g',
  sender_id: null,
  type: 'system',
  body: '안내',
  ref_type,
  ref_id,
  created_at: '2026-11-26T01:00:00Z',
});

describe('systemMessageRoute', () => {
  it('CHAT-R6: record → 하루 영상 경로, 기록이 없으면 null, challenge → 상세, member → null', () => {
    const rec = { challenge_id: C, user_id: U, day_key: '2026-11-26' };
    expect(systemMessageRoute(sys('record', R), rec)).toBe(`/challenge/${C}/reel/${U}/2026-11-26`);
    expect(systemMessageRoute(sys('record', R), null)).toBeNull();
    expect(systemMessageRoute(sys('record', R))).toBeNull();
    expect(systemMessageRoute(sys('challenge', C))).toBe(`/challenge/${C}`);
    expect(systemMessageRoute(sys('challenge', null))).toBeNull();
    expect(systemMessageRoute(sys('member', U))).toBeNull();
    expect(systemMessageRoute(sys(null, null))).toBeNull();
    // 일반 메시지는 이동하지 않는다
    expect(systemMessageRoute({ ...sys('challenge', C), type: 'text', sender_id: U })).toBeNull();
  });
});

describe('isSystemOpenable', () => {
  it('CHAT-R6: 기록 소식·챌린지 안내만 누를 수 있고, 입장·나가기 안내와 일반 메시지는 아님', () => {
    expect(isSystemOpenable(sys('record', R))).toBe(true);
    expect(isSystemOpenable(sys('challenge', C))).toBe(true);
    expect(isSystemOpenable(sys('record', null))).toBe(false);
    expect(isSystemOpenable(sys('member', U))).toBe(false);
    expect(isSystemOpenable(sys(null, null))).toBe(false);
    expect(isSystemOpenable({ ...sys('record', R), type: 'text', sender_id: U })).toBe(false);
  });
});
