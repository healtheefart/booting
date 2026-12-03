import { canRecordChallenge, cardsWakeAt, recordButtonState, startLabel, todayLabel } from './card-state';
import { cardRow } from './test-row';

const at = (kst: string): Date => new Date(`${kst}+09:00`);
const rec = (kst: string, day_key: string) => ({ captured_at: at(kst).toISOString(), day_key });

describe('recordButtonState', () => {
  const now = at('2026-11-23T12:00:00');

  it('CTAB-R4: 진행 중이고 제한에 걸리지 않으면 활성', () => {
    expect(recordButtonState(cardRow(), now)).toEqual({ enabled: true, reason: null });
  });

  it('CTAB-R4: 하루 1회 챌린지를 찍어 대기열에 있으면(오프라인) 비활성', () => {
    const row = cardRow({ challenge_id: 'c1', record_limit: { mode: 'per_day', value: 1 } });
    const queued = [{ id: 'q1', challengeId: 'c1', capturedAt: now.toISOString(), state: 'pending' as const }];
    expect(recordButtonState(row, now, queued)).toEqual({ enabled: false, reason: '다음 기록은 내일 오전 4시부터' });
    expect(recordButtonState(row, now, [{ ...queued[0]!, challengeId: 'c2' }]).enabled).toBe(true);
  });

  it('CTAB-R4: 시작 전 비활성과 문구', () => {
    expect(recordButtonState(cardRow({ start_date: '2026-11-25' }), now)).toEqual({
      enabled: false,
      reason: '11/25부터 기록할 수 있어요',
    });
  });

  it('CTAB-R4: 시작 전 판단은 KST 새벽 4시 기준(11/25 03:59는 아직 11/24)', () => {
    const row = cardRow({ start_date: '2026-11-25' });
    expect(recordButtonState(row, at('2026-11-25T03:59:00')).enabled).toBe(false);
    expect(recordButtonState(row, at('2026-11-25T04:00:00')).enabled).toBe(true);
  });

  it('CHL-R17: 종료일이 지나면 기록하기 비활성', () => {
    const row = cardRow({
      end_date: '2026-11-22',
      record_limit: { mode: 'interval', value: 3 },
      today_records: [rec('2026-11-23T12:00:00', '2026-11-23')],
    });
    expect(recordButtonState(row, at('2026-11-23T13:00:00'))).toEqual({
      enabled: false,
      reason: '끝난 챌린지예요',
    });
  });

  it('CHL-R17: 종료일 판단도 KST 새벽 4시 기준(11/23 종료면 11/24 03:59까지 기록 가능)', () => {
    const row = cardRow({ end_date: '2026-11-23' });
    expect(recordButtonState(row, at('2026-11-24T03:59:00')).enabled).toBe(true);
    expect(recordButtonState(row, at('2026-11-24T04:00:00'))).toEqual({ enabled: false, reason: '끝난 챌린지예요' });
  });

  it('CTAB-R4: interval 제한 시 다음 시각 문구', () => {
    const row = cardRow({
      record_limit: { mode: 'interval', value: 3 },
      today_records: [rec('2026-11-23T12:00:00', '2026-11-23')],
    });
    expect(recordButtonState(row, at('2026-11-23T13:00:00'))).toEqual({
      enabled: false,
      reason: '다음 기록은 오늘 오후 3시부터',
    });
  });

  it('CTAB-R4: per_day를 채우면 "다음 기록은 내일 오전 4시부터"', () => {
    const row = cardRow({
      record_limit: { mode: 'per_day', value: 1 },
      today_records: [rec('2026-11-23T09:00:00', '2026-11-23')],
    });
    expect(recordButtonState(row, now)).toEqual({ enabled: false, reason: '다음 기록은 내일 오전 4시부터' });
  });

  it('CTAB-R4: 새벽 1시에 전날 몫을 채웠으면 같은 날짜 04:00이라 "내일"이 아니라 "오늘"', () => {
    const row = cardRow({
      record_limit: { mode: 'per_day', value: 1 },
      today_records: [rec('2026-11-24T00:30:00', '2026-11-23')],
    });
    expect(recordButtonState(row, at('2026-11-24T01:00:00')).reason).toBe('다음 기록은 오늘 오전 4시부터');
  });

  it('CTAB-R4: interval이 날짜를 넘기면 "내일"과 오전·오후 시각(상세·촬영과 같은 표기, #59)', () => {
    const at2 = (h: string) =>
      cardRow({ record_limit: { mode: 'interval', value: 3 }, today_records: [rec(h, '2026-11-23')] });
    expect(recordButtonState(at2('2026-11-23T22:30:00'), at('2026-11-23T23:00:00')).reason).toBe(
      '다음 기록은 내일 오전 1시 30분부터',
    );
    expect(recordButtonState(at2('2026-11-23T21:00:00'), at('2026-11-23T22:00:00')).reason).toBe(
      '다음 기록은 내일 오전 12시부터',
    );
  });
});

describe('todayLabel', () => {
  it('CTAB-R3: 인증형·누적형은 오늘 기록 횟수', () => {
    expect(todayLabel(cardRow({ today_count: 2 }))).toBe('오늘 2번 기록');
    expect(todayLabel(cardRow({ type: 'accumulate', today_count: 1 }))).toBe('오늘 1번 기록');
  });

  it('CTAB-R3: 인증형·누적형이 오늘 기록이 없으면 아직 안 함', () => {
    expect(todayLabel(cardRow({ today_count: 0 }))).toBe('오늘 아직 기록 전');
    expect(todayLabel(cardRow({ type: 'accumulate', today_count: 0 }))).toBe('오늘 아직 기록 전');
  });

  it("CTAB-R3: 예산형은 '오늘 아직 안 함'을 쓰지 않음", () => {
    expect(todayLabel(cardRow({ type: 'budget', today_count: 0, today_amount: 0 }))).toBe('오늘 ₩0');
    expect(todayLabel(cardRow({ type: 'budget', today_count: 0, today_amount: null }))).toBe('오늘 ₩0');
    expect(todayLabel(cardRow({ type: 'budget', today_count: 2, today_amount: 4500 }))).toBe('오늘 ₩4,500');
  });
});

describe('startLabel', () => {
  it("CTAB-R3: 시작 전이면 '11/25 시작'", () => {
    expect(startLabel(cardRow({ start_date: '2026-11-25' }), '2026-11-23')).toBe('11/25 시작');
    expect(startLabel(cardRow({ start_date: '2026-12-01' }), '2026-11-23')).toBe('12/1 시작');
  });

  it('CTAB-R3: 시작했으면 null', () => {
    expect(startLabel(cardRow({ start_date: '2026-11-23' }), '2026-11-23')).toBeNull();
    expect(startLabel(cardRow({ start_date: '2026-11-01' }), '2026-11-23')).toBeNull();
  });
});

describe('cardsWakeAt', () => {
  const NOW_W = new Date('2026-11-25T03:00:00Z'); // KST 12:00, day_key 2026-11-25
  const NEXT_BOUNDARY = Date.parse('2026-11-25T19:00:00Z'); // 11/26 KST 04:00

  it('CTAB-R4: 막힌 카드가 없으면 다음 하루 경계(KST 04:00)에 다시 판정한다', () => {
    expect(cardsWakeAt([cardRow()], [], NOW_W)).toBe(NEXT_BOUNDARY);
    expect(cardsWakeAt([], [], NOW_W)).toBe(NEXT_BOUNDARY);
  });

  it('CTAB-R4, REC-R7: 간격 제한이 먼저 풀리면 그 시각에 다시 판정한다(대기열 기록 포함)', () => {
    const row = cardRow({ record_limit: { mode: 'interval', value: 2 } });
    const queued = [{ id: 'q', challengeId: 'c', capturedAt: '2026-11-25T02:30:00Z', state: 'pending' as const }];
    expect(cardsWakeAt([row, cardRow({ challenge_id: 'd' })], queued, NOW_W)).toBe(Date.parse('2026-11-25T04:30:00Z'));
  });

  it('CTAB-R4: 시작 전·끝난 카드는 하루 경계에서 다시 판정한다', () => {
    const rows = [cardRow({ start_date: '2026-11-26' }), cardRow({ challenge_id: 'e', end_date: '2026-11-24' })];
    expect(cardsWakeAt(rows, [], NOW_W)).toBe(NEXT_BOUNDARY);
  });
});

describe('canRecordChallenge', () => {
  const now = at('2026-11-23T12:00:00');

  it('SOC-R3: 카드 버튼이 켜져 있으면 true, 제한·시작 전·내 카드에 없으면 false', () => {
    const rows = [
      cardRow({ challenge_id: 'c1' }),
      cardRow({ challenge_id: 'c2', start_date: '2026-11-25' }),
      cardRow({ challenge_id: 'c3', record_limit: { mode: 'per_day', value: 1 } }),
    ];
    expect(canRecordChallenge(rows, 'c1', now)).toBe(true);
    expect(canRecordChallenge(rows, 'c2', now)).toBe(false);
    expect(canRecordChallenge(rows, 'c3', now)).toBe(true);
    const queued = [{ id: 'q1', challengeId: 'c3', capturedAt: now.toISOString(), state: 'pending' as const }];
    expect(canRecordChallenge(rows, 'c3', now, queued)).toBe(false);
    expect(canRecordChallenge(rows, 'nope', now)).toBe(false);
  });
});
