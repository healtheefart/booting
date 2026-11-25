import type { RecordContext } from './record-context';
import { blockedUntil, formatWhen } from './limit-notice';

const KST = (iso: string) => new Date(`${iso}+09:00`);

describe('formatWhen', () => {
  it('REC-R7: 오늘이면 "오늘 오후 3시 20분"처럼 알려 준다', () => {
    expect(formatWhen(KST('2026-11-25T15:20:00'), KST('2026-11-25T10:00:00'))).toBe('오늘 오후 3시 20분');
  });

  it('REC-R7: 정각은 분을 뺀다, 다음 날 새벽 4시는 "내일 오전 4시"', () => {
    expect(formatWhen(KST('2026-11-26T04:00:00'), KST('2026-11-25T10:00:00'))).toBe('내일 오전 4시');
  });

  it('REC-R7: 자정 직후는 오전 12시, 정오는 오후 12시', () => {
    expect(formatWhen(KST('2026-11-26T00:05:00'), KST('2026-11-25T23:00:00'))).toBe('내일 오전 12시 5분');
    expect(formatWhen(KST('2026-11-25T12:00:00'), KST('2026-11-25T09:00:00'))).toBe('오늘 오후 12시');
  });

  it('REC-R7: 이틀 이상 뒤면 날짜로 알려 준다', () => {
    expect(formatWhen(KST('2026-11-28T09:30:00'), KST('2026-11-25T09:00:00'))).toBe('11월 28일 오전 9시 30분');
  });
});

const ctx = (over: Partial<RecordContext>): RecordContext => ({
  challengeId: 'c1',
  groupId: 'g1',
  title: 't',
  icon: null,
  fields: [],
  nonNegativeKey: undefined,
  recordLimit: { mode: 'per_day', value: 1 },
  myRecords: [],
  ...over,
});

describe('blockedUntil', () => {
  const now = KST('2026-11-25T10:00:00');

  it('REC-R7: 기록할 수 있으면 null', () => {
    expect(blockedUntil(ctx({}), [], now)).toBeNull();
  });

  it('REC-R7: 하루 1회를 이미 채웠으면 다음 새벽 4시까지 막는다', () => {
    const c = ctx({
      myRecords: [{ id: 'r1', captured_at: KST('2026-11-25T08:00:00').toISOString(), day_key: '2026-11-25' }],
    });
    expect(blockedUntil(c, [], now)?.toISOString()).toBe(KST('2026-11-26T04:00:00').toISOString());
  });

  it('REC-R7: 아직 올라가지 않은 대기열 기록도 센다(오프라인에서 제한을 넘겨 찍지 않게)', () => {
    const queued = [
      {
        id: 'q1',
        challengeId: 'c1',
        capturedAt: KST('2026-11-25T09:00:00').toISOString(),
        state: 'pending' as const,
      },
    ];
    expect(blockedUntil(ctx({}), queued, now)).not.toBeNull();
  });

  it('REC-R7: 서버가 거부한(rejected) 대기열 기록과 다른 챌린지 기록은 세지 않는다', () => {
    const queued = [
      { id: 'q1', challengeId: 'c1', capturedAt: KST('2026-11-25T09:00:00').toISOString(), state: 'rejected' as const },
      {
        id: 'q2',
        challengeId: 'other',
        capturedAt: KST('2026-11-25T09:00:00').toISOString(),
        state: 'pending' as const,
      },
    ];
    expect(blockedUntil(ctx({}), queued, now)).toBeNull();
  });

  it('REC-R7: N시간 간격이면 마지막 기록 + N시간까지 막는다', () => {
    const c = ctx({
      recordLimit: { mode: 'interval', value: 3 },
      myRecords: [{ id: 'r1', captured_at: KST('2026-11-25T09:00:00').toISOString(), day_key: '2026-11-25' }],
    });
    expect(blockedUntil(c, [], now)?.toISOString()).toBe(KST('2026-11-25T12:00:00').toISOString());
  });
});
