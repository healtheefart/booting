import { nextRecordAt, withQueuedRecords } from './record-limit';

// 2026-11-23 day_key는 2026-11-22T19:00Z(= 11/23 04:00 KST)부터 시작한다.
const at = (kst: string): Date => new Date(`${kst}+09:00`);
const rec = (kst: string, day_key: string) => ({ captured_at: at(kst).toISOString(), day_key });

describe('nextRecordAt', () => {
  const now = at('2026-11-23T12:00:00');

  it('CHL-R5: 제한 없음이고 기록이 적으면 지금 가능(null)', () => {
    expect(nextRecordAt({ mode: 'none' }, [rec('2026-11-23T09:00:00', '2026-11-23')], now)).toBeNull();
  });

  it('REC-R7: per_day 1이고 오늘 기록이 있으면 내일 04:00 KST', () => {
    const r = nextRecordAt({ mode: 'per_day', value: 1 }, [rec('2026-11-23T09:00:00', '2026-11-23')], now);
    expect(r?.toISOString()).toBe(at('2026-11-24T04:00:00').toISOString());
  });

  it('REC-R7: per_day 2이고 오늘 1개면 지금 가능', () => {
    expect(nextRecordAt({ mode: 'per_day', value: 2 }, [rec('2026-11-23T09:00:00', '2026-11-23')], now)).toBeNull();
  });

  it('REC-R7: per_day는 어제 기록을 세지 않는다', () => {
    expect(nextRecordAt({ mode: 'per_day', value: 1 }, [rec('2026-11-23T03:59:00', '2026-11-22')], now)).toBeNull();
  });

  it('REC-R13: 새벽 3시(전날 day_key)에 per_day 1을 채웠으면 같은 날 04:00부터', () => {
    const night = at('2026-11-24T03:00:00');
    const r = nextRecordAt({ mode: 'per_day', value: 1 }, [rec('2026-11-23T09:00:00', '2026-11-23')], night);
    expect(r?.toISOString()).toBe(at('2026-11-24T04:00:00').toISOString());
  });

  it('REC-R7: interval 3이면 마지막 기록 + 3시간', () => {
    const r = nextRecordAt({ mode: 'interval', value: 3 }, [rec('2026-11-23T10:30:00', '2026-11-23')], now);
    expect(r?.toISOString()).toBe(at('2026-11-23T13:30:00').toISOString());
  });

  it('REC-R7: interval은 가장 늦은 기록 기준이고, 시간이 지났으면 지금 가능', () => {
    const mine = [rec('2026-11-23T10:30:00', '2026-11-23'), rec('2026-11-23T08:00:00', '2026-11-23')];
    expect(nextRecordAt({ mode: 'interval', value: 1 }, mine, now)).toBeNull();
    expect(nextRecordAt({ mode: 'interval', value: 3 }, [...mine].reverse(), now)?.toISOString()).toBe(
      at('2026-11-23T13:30:00').toISOString(),
    );
  });

  it('REC-R7: interval은 날이 바뀌어도 이어서 잰다', () => {
    const r = nextRecordAt(
      { mode: 'interval', value: 3 },
      [rec('2026-11-23T03:00:00', '2026-11-22')],
      at('2026-11-23T04:30:00'),
    );
    expect(r?.toISOString()).toBe(at('2026-11-23T06:00:00').toISOString());
  });

  it('CHL-R5: 제한 없음이어도 오늘 30개면 내일 04:00 KST', () => {
    const mine = Array.from({ length: 30 }, () => rec('2026-11-23T09:00:00', '2026-11-23'));
    expect(nextRecordAt({ mode: 'none' }, mine, now)?.toISOString()).toBe(at('2026-11-24T04:00:00').toISOString());
    expect(nextRecordAt({ mode: 'none' }, mine.slice(1), now)).toBeNull();
  });

  it('CHL-R5: interval이어도 30개 상한이 더 늦으면 상한 기준', () => {
    const mine = Array.from({ length: 30 }, () => rec('2026-11-23T11:00:00', '2026-11-23'));
    expect(nextRecordAt({ mode: 'interval', value: 1 }, mine, now)?.toISOString()).toBe(
      at('2026-11-24T04:00:00').toISOString(),
    );
  });
});

describe('withQueuedRecords', () => {
  const job = (
    id: string,
    kst: string,
    p: Partial<{ challengeId: string; state: 'pending' | 'uploading' | 'stalled' | 'rejected' }> = {},
  ) => ({
    id,
    challengeId: p.challengeId ?? 'c1',
    capturedAt: at(kst).toISOString(),
    state: p.state ?? 'pending',
  });

  it('REC-R7: 같은 챌린지의 대기열 기록(대기·올리는 중·멈춤)을 더하고 day_key는 촬영 시각으로 계산한다', () => {
    const merged = withQueuedRecords(
      [{ id: 's1', ...rec('2026-11-23T09:00:00', '2026-11-23') }],
      [
        job('q1', '2026-11-23T10:00:00'),
        job('q2', '2026-11-23T03:59:00', { state: 'uploading' }),
        job('q3', '2026-11-23T11:00:00', { state: 'stalled' }),
      ],
      'c1',
    );
    expect(merged.map((r) => [r.id, r.day_key])).toEqual([
      ['s1', '2026-11-23'],
      ['q1', '2026-11-23'],
      ['q2', '2026-11-22'],
      ['q3', '2026-11-23'],
    ]);
  });

  it('REC-R7: 다른 챌린지와 서버가 거부한(rejected) 기록은 넣지 않는다', () => {
    const merged = withQueuedRecords(
      [],
      [
        job('q1', '2026-11-23T10:00:00', { challengeId: 'c2' }),
        job('q2', '2026-11-23T10:00:00', { state: 'rejected' }),
      ],
      'c1',
    );
    expect(merged).toEqual([]);
  });

  it('REC-R7: 서버에 이미 올라간 id는 한 번만 센다', () => {
    const merged = withQueuedRecords(
      [{ id: 'q1', ...rec('2026-11-23T10:00:00', '2026-11-23') }],
      [job('q1', '2026-11-23T10:00:00', { state: 'uploading' })],
      'c1',
    );
    expect(merged).toHaveLength(1);
  });

  it('REC-R7: 하루 1회 챌린지를 오프라인으로 찍어 대기 중이면 다음 기록은 내일 04:00', () => {
    const mine = withQueuedRecords([], [job('q1', '2026-11-23T10:00:00')], 'c1');
    expect(nextRecordAt({ mode: 'per_day', value: 1 }, mine, at('2026-11-23T12:00:00'))?.toISOString()).toBe(
      '2026-11-23T19:00:00.000Z',
    );
  });
});
