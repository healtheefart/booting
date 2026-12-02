import {
  detailActions,
  goalSummary,
  normalizeCustomTitle,
  parseChallengeDetail,
  phaseOf,
  progressText,
  type RawDetail,
} from './detail';

const CID = '22222222-2222-4222-8222-222222222222';
const GID = '11111111-1111-4111-8111-111111111111';
const ME = 'u-me';
const OTHER = 'u-other';

const challengeRow = (over: Record<string, unknown> = {}) => ({
  id: CID,
  group_id: GID,
  type: 'proof',
  title: '헬스 30일',
  icon: '💪',
  start_date: '2026-11-20',
  end_date: '2026-12-20',
  goal_value: 20,
  budget_amount: null,
  metric_field_id: null,
  record_limit: { mode: 'none' },
  ranking_enabled: false,
  ...over,
});

const raw = (over: Partial<RawDetail> = {}): RawDetail => ({
  challenge: challengeRow(),
  fields: [],
  me: { custom_title: null },
  progress: [
    { user_id: OTHER, days: 10, streak: 3, rate: 0.5, spent: null, remaining: null, total: null },
    { user_id: ME, days: 4, streak: 1, rate: 0.2, spent: null, remaining: null, total: null },
  ],
  profiles: [
    { id: ME, nickname: '나', avatar_url: 'me.jpg' },
    { id: OTHER, nickname: '엄마', avatar_url: null },
  ],
  members: [
    { user_id: ME, left_at: null },
    { user_id: OTHER, left_at: null },
  ],
  todayRecords: [{ user_id: OTHER }, { user_id: OTHER }],
  myRecords: [],
  today: '2026-11-25',
  userId: ME,
  ...over,
});

describe('challenge detail', () => {
  describe('parseChallengeDetail', () => {
    it('CHL-R13: 내 제목이 있으면 내 화면 제목으로, 없으면 기본 제목', () => {
      expect(parseChallengeDetail(raw()).myTitle).toBe('헬스 30일');
      expect(parseChallengeDetail(raw({ me: { custom_title: '내 운동' } })).myTitle).toBe('내 운동');
      expect(parseChallengeDetail(raw({ me: { custom_title: '내 운동' } })).title).toBe('헬스 30일');
    });

    it('CHL-R6: 내 참여 행이 없으면 참여하지 않은 것', () => {
      expect(parseChallengeDetail(raw()).joined).toBe(true);
      expect(parseChallengeDetail(raw({ me: null })).joined).toBe(false);
      expect(parseChallengeDetail(raw({ me: null })).myTitle).toBe('헬스 30일');
    });

    it('CHL-R7: 참여자는 내가 맨 앞이고 진행률 문구와 오늘 기록 수가 붙는다', () => {
      const d = parseChallengeDetail(raw());
      expect(d.participants.map((p) => p.userId)).toEqual([ME, OTHER]);
      expect(d.participants[0]).toMatchObject({ isMe: true, nickname: '나', avatarPath: 'me.jpg', todayCount: 0 });
      expect(d.participants[1]).toMatchObject({
        isMe: false,
        nickname: '엄마',
        avatarPath: null,
        todayCount: 2,
        progress: '달성 50%',
        streak: 3,
      });
      expect(d.participants[1]?.fill).toBeCloseTo(0.5);
      expect(d.participants[0]?.fill).toBeCloseTo(0.2);
    });

    it('프로필을 볼 수 없는 참여자는 대체 이름을 쓴다', () => {
      const d = parseChallengeDetail(raw({ profiles: [] }));
      expect(d.participants[1]?.nickname).toBe('이름을 알 수 없어요');
    });

    it('GRP-R16: 그룹을 나갔거나 내보내진 참여자는 이름 옆에 (나감)이 붙는다', () => {
      const left = [
        { user_id: ME, left_at: null },
        { user_id: OTHER, left_at: '2026-11-24T00:00:00Z' },
      ];
      const d = parseChallengeDetail(raw({ members: left }));
      expect(d.participants.map((p) => p.nickname)).toEqual(['나', '엄마 (나감)']);
      const unknown = parseChallengeDetail(raw({ members: left, profiles: [] }));
      expect(unknown.participants[1]?.nickname).toBe('이름을 알 수 없어요 (나감)');
    });

    it('CHL-R8: 예산형 진행률은 남은 예산, 초과면 초과 표시', () => {
      const d = parseChallengeDetail(
        raw({
          challenge: challengeRow({ type: 'budget', goal_value: null, budget_amount: 50000, metric_field_id: 'f1' }),
          fields: [{ id: 'f1', key: 'amt', unit: '원' }],
          progress: [
            { user_id: ME, days: 1, streak: 1, rate: null, spent: 53000, remaining: -3000, total: null },
            { user_id: OTHER, days: 1, streak: 1, rate: null, spent: 1000, remaining: 49000, total: null },
          ],
        }),
      );
      expect(d.participants[0]?.progress).toBe('초과 ₩3,000');
      expect(d.participants[1]?.progress).toBe('남은 예산 ₩49,000');
      // 쌓인 양은 쓴 양 / 예산, 넘으면 가득
      expect(d.participants[0]?.fill).toBe(1);
      expect(d.participants[1]?.fill).toBeCloseTo(0.02);
    });

    it('CHL-R9: 누적형 진행률은 합계 / 목표와 단위, numeric 문자열도 받는다', () => {
      const d = parseChallengeDetail(
        raw({
          challenge: challengeRow({ type: 'accumulate', goal_value: 100, metric_field_id: 'f1' }),
          fields: [
            { id: 'f0', key: 'memo', unit: null },
            { id: 'f1', key: 'km', unit: 'km' },
          ],
          progress: [{ user_id: ME, days: 2, streak: 2, rate: '0.325', spent: null, remaining: null, total: '32.5' }],
        }),
      );
      expect(d.unit).toBe('km');
      expect(d.participants[0]?.progress).toBe('32.5 / 100 km');
      expect(d.participants[0]?.fill).toBeCloseTo(0.325);
    });

    it('CHL-R3: 집계 항목이 없으면 단위는 null', () => {
      expect(parseChallengeDetail(raw()).unit).toBeNull();
    });

    it('REC-R7: 내 서버 기록을 기록 제한 판정에 쓰도록 담는다', () => {
      const d = parseChallengeDetail(
        raw({ myRecords: [{ id: 'r1', captured_at: '2026-11-25T01:00:00Z', day_key: '2026-11-25' }] }),
      );
      expect(d.myRecords).toEqual([{ id: 'r1', captured_at: '2026-11-25T01:00:00Z', day_key: '2026-11-25' }]);
    });

    it('모양이 어긋난 응답은 던진다', () => {
      expect(() => parseChallengeDetail(raw({ challenge: { id: 1 } }))).toThrow();
    });

    it('기록 제한과 랭킹, 기간을 그대로 담는다', () => {
      const d = parseChallengeDetail(
        raw({ challenge: challengeRow({ record_limit: { mode: 'per_day', value: 2 }, ranking_enabled: true }) }),
      );
      expect(d.recordLimit).toEqual({ mode: 'per_day', value: 2 });
      expect(d.rankingEnabled).toBe(true);
      expect([d.startDate, d.endDate, d.today]).toEqual(['2026-11-20', '2026-12-20', '2026-11-25']);
    });
  });

  describe('progressText', () => {
    it('진행률 행이 비어 있어도 문구를 만든다', () => {
      expect(
        progressText('accumulate', { rate: null, remaining: null, total: null }, { goalValue: 10, unit: null }),
      ).toBe('0 / 10');
    });
  });

  describe('phaseOf', () => {
    it('CHL-R17: 시작 전, 진행 중, 끝남(종료일 다음 날부터)', () => {
      expect(phaseOf('2026-11-26', '2026-12-01', '2026-11-25')).toBe('upcoming');
      expect(phaseOf('2026-11-25', '2026-12-01', '2026-11-25')).toBe('ongoing');
      expect(phaseOf('2026-11-20', '2026-11-25', '2026-11-25')).toBe('ongoing');
      expect(phaseOf('2026-11-20', '2026-11-24', '2026-11-25')).toBe('ended');
    });
  });

  describe('detailActions', () => {
    const NOW = new Date('2026-11-25T03:00:00Z'); // KST 12:00, day_key 2026-11-25
    const d = (over: Partial<RawDetail> = {}) => parseChallengeDetail(raw(over));

    it('CHL-R6: 참여하지 않았고 끝나지 않았으면 참여하기', () => {
      const a = detailActions(d({ me: null }), [], NOW);
      expect(a).toMatchObject({ phase: 'ongoing', canJoin: true, canLeave: false, record: null });
    });

    it('CHL-R16: 시작 전 챌린지에도 참여할 수 있다', () => {
      const a = detailActions(d({ me: null, challenge: challengeRow({ start_date: '2026-11-28' }) }), [], NOW);
      expect(a.canJoin).toBe(true);
      expect(a.phase).toBe('upcoming');
    });

    it('CHL-R6, R17: 끝난 챌린지는 참여할 수 없다', () => {
      const a = detailActions(d({ me: null, challenge: challengeRow({ end_date: '2026-11-24' }) }), [], NOW);
      expect(a).toMatchObject({ phase: 'ended', canJoin: false, canLeave: false, record: null });
    });

    it('CHL-R16: 참여 중이면 참여 취소를 보여 준다', () => {
      const a = detailActions(d(), [], NOW);
      expect(a).toMatchObject({ canJoin: false, canLeave: true });
      expect(a.record).toEqual({ enabled: true, reason: null, until: null, startDate: '2026-11-20' });
    });

    it('CHL-R17: 끝난 챌린지에서는 기록 버튼과 참여 취소를 숨긴다(참여 중이어도)', () => {
      const a = detailActions(d({ challenge: challengeRow({ end_date: '2026-11-24' }) }), [], NOW);
      expect(a.phase).toBe('ended');
      expect(a.record).toBeNull();
      expect(a.canLeave).toBe(false); // 끝난 챌린지는 참여 취소도 못 한다(서버 challenge_ended)
    });

    it('CHL-R16: 시작 전 챌린지의 기록 버튼은 시작일을 알려 준다', () => {
      const a = detailActions(d({ challenge: challengeRow({ start_date: '2026-11-28' }) }), [], NOW);
      expect(a.record).toMatchObject({ enabled: false, reason: 'upcoming', startDate: '2026-11-28' });
    });

    it('REC-R7: 기록 제한은 서버 기록과 대기열 기록을 합쳐서 판정한다', () => {
      const limited = challengeRow({ record_limit: { mode: 'per_day', value: 1 } });
      expect(detailActions(d({ challenge: limited }), [], NOW).record?.enabled).toBe(true);
      const queued = [{ id: 'q1', challengeId: CID, capturedAt: '2026-11-25T02:00:00Z', state: 'pending' as const }];
      const a = detailActions(d({ challenge: limited }), queued, NOW);
      expect(a.record).toMatchObject({ enabled: false, reason: 'limit' });
      expect(a.record?.until?.toISOString()).toBe('2026-11-25T19:00:00.000Z'); // 다음 새벽 4시(KST)
    });

    it('REC-R7: 다른 챌린지의 대기열 기록과 거부된 기록은 세지 않는다', () => {
      const limited = challengeRow({ record_limit: { mode: 'per_day', value: 1 } });
      const queued = [
        { id: 'q1', challengeId: 'other', capturedAt: '2026-11-25T02:00:00Z', state: 'pending' as const },
        { id: 'q2', challengeId: CID, capturedAt: '2026-11-25T02:00:00Z', state: 'rejected' as const },
      ];
      expect(detailActions(d({ challenge: limited }), queued, NOW).record?.enabled).toBe(true);
    });

    it('REC-R7: 서버에 이미 올라간 기록은 대기열과 겹쳐도 한 번만 센다', () => {
      const limited = challengeRow({ record_limit: { mode: 'per_day', value: 2 } });
      const server = [{ id: 'r1', captured_at: '2026-11-25T01:00:00Z', day_key: '2026-11-25' }];
      const queued = [{ id: 'r1', challengeId: CID, capturedAt: '2026-11-25T01:00:00Z', state: 'uploading' as const }];
      expect(detailActions(d({ challenge: limited, myRecords: server }), queued, NOW).record?.enabled).toBe(true);
    });
  });

  describe('goalSummary', () => {
    it('CHL-R2: 타입별 목표 문구', () => {
      expect(goalSummary(parseChallengeDetail(raw()))).toBe('목표 20일');
      const budget = parseChallengeDetail(
        raw({ challenge: challengeRow({ type: 'budget', goal_value: null, budget_amount: 50000 }) }),
      );
      expect(goalSummary(budget)).toBe('예산 ₩50,000');
      const acc = parseChallengeDetail(
        raw({
          challenge: challengeRow({ type: 'accumulate', goal_value: 100, metric_field_id: 'f1' }),
          fields: [{ id: 'f1', key: 'km', unit: 'km' }],
        }),
      );
      expect(goalSummary(acc)).toBe('목표 100 km');
      const noUnit = parseChallengeDetail(raw({ challenge: challengeRow({ type: 'accumulate', goal_value: 7 }) }));
      expect(goalSummary(noUnit)).toBe('목표 7');
    });
  });

  describe('normalizeCustomTitle', () => {
    it('CHL-R13: 앞뒤 공백을 빼고 1~20자면 받는다', () => {
      expect(normalizeCustomTitle('  내 운동 ')).toEqual({ ok: true, title: '내 운동' });
      expect(normalizeCustomTitle('가'.repeat(20))).toEqual({ ok: true, title: '가'.repeat(20) });
    });

    it('CHL-R13: 비우면 내 제목을 지운다(null)', () => {
      expect(normalizeCustomTitle('   ')).toEqual({ ok: true, title: null });
    });

    it('CHL-R13: 20자를 넘으면 받지 않는다(글자는 코드 포인트 단위)', () => {
      expect(normalizeCustomTitle('가'.repeat(21))).toEqual({ ok: false });
      expect(normalizeCustomTitle('😀'.repeat(20))).toEqual({ ok: true, title: '😀'.repeat(20) });
      expect(normalizeCustomTitle('😀'.repeat(21))).toEqual({ ok: false });
    });
  });
});
