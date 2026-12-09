import { cardView } from './card-view';
import { cardRow } from './test-row';

const NOW = new Date('2026-11-25T03:00:00Z'); // KST 12:00, day_key 2026-11-25
const label = (state: string) => (state === 'stalled' || state === 'rejected' ? '올리지 못했어요' : '올리는 중');
const job = (challengeId: string, state: 'pending' | 'uploading' | 'stalled' | 'rejected' = 'pending') => ({
  id: `j-${challengeId}-${state}`,
  challengeId,
  capturedAt: '2026-11-25T02:00:00Z',
  state,
});

describe('cardView', () => {
  it('GRP-R24: 1대1 방(group_name null)은 넘긴 방 이름 표로 채운다', () => {
    const row = cardRow({ group_id: 'd1', group_name: null });
    expect(cardView(row, [], NOW, label, { d1: '엄마' }).groupName).toBe('엄마');
    expect(cardView(row, [], NOW, label).groupName).toBe('');
  });

  it('CTAB-R3: 내 제목이 있으면 그것, 없으면 기본 제목. 아이콘과 그룹 이름을 담는다', () => {
    const v = cardView(cardRow({ custom_title: '내 헬스', icon: '💪' }), [], NOW, label);
    expect(v).toMatchObject({ title: '내 헬스', icon: '💪', groupName: '우리 가족' });
    expect(cardView(cardRow(), [], NOW, label).title).toBe('헬스');
  });

  it('CTAB-R10: 카드 뷰에 형식 이름(인증형·예산형·누적형)을 담는다', () => {
    expect(cardView(cardRow(), [], NOW, label).typeName).toBe('인증형');
    expect(cardView(cardRow({ type: 'budget', remaining: 12000 }), [], NOW, label).typeName).toBe('예산형');
    expect(cardView(cardRow({ type: 'accumulate', total: 30, goal_value: 100 }), [], NOW, label).typeName).toBe(
      '누적형',
    );
  });

  it('CTAB-R3: 타입별 진행률 문구', () => {
    expect(cardView(cardRow({ rate: 0.4 }), [], NOW, label).progress).toBe('달성 40%');
    expect(cardView(cardRow({ type: 'budget', remaining: 12000 }), [], NOW, label).progress).toBe('남은 예산 ₩12,000');
    expect(cardView(cardRow({ type: 'accumulate', total: 30, goal_value: 100 }), [], NOW, label).progress).toBe(
      '30 / 100',
    );
  });

  it('CTAB-R3: 누적형 진행률에 집계 항목 단위를 붙인다(상세와 같은 표기)', () => {
    const row = cardRow({ type: 'accumulate', total: 30, goal_value: 100, unit: 'km' });
    expect(cardView(row, [], NOW, label).progress).toBe('30 / 100 km');
  });

  it('디자인: 쌓인 양(fill)은 기존 진행 값만 쓴다(인증형 달성률, 예산형 쓴 양, 누적형 합계/목표)', () => {
    expect(cardView(cardRow({ rate: 0.4 }), [], NOW, label).fill).toBeCloseTo(0.4);
    expect(cardView(cardRow({ rate: null }), [], NOW, label).fill).toBe(0);
    const budget = cardRow({ type: 'budget', goal_value: null, budget_amount: 50000, spent: 12500, remaining: 37500 });
    expect(cardView(budget, [], NOW, label).fill).toBeCloseTo(0.25);
    const over = cardRow({ type: 'budget', goal_value: null, budget_amount: 50000, spent: 53000, remaining: -3000 });
    expect(cardView(over, [], NOW, label).fill).toBe(1);
    expect(cardView(cardRow({ type: 'accumulate', total: 30, goal_value: 100 }), [], NOW, label).fill).toBeCloseTo(0.3);
    expect(cardView(cardRow({ type: 'accumulate', total: 30, goal_value: null }), [], NOW, label).fill).toBe(0);
  });

  it('CTAB-R3: 오늘 상태와 시작일', () => {
    expect(cardView(cardRow({ today_count: 2 }), [], NOW, label).today).toBe('오늘 2번 기록');
    expect(cardView(cardRow({ start_date: '2026-11-30' }), [], NOW, label).start).toBe('11/30 시작');
    expect(cardView(cardRow(), [], NOW, label).start).toBeNull();
  });

  it('CTAB-R4: 시작 전이면 버튼 비활성과 이유', () => {
    const v = cardView(cardRow({ start_date: '2026-11-30' }), [], NOW, label);
    expect(v.button).toEqual({ enabled: false, reason: '11/30부터 기록할 수 있어요' });
  });

  it('CTAB-R4, REC-R7: 대기열 기록도 기록 제한에 넣는다', () => {
    const row = cardRow({ record_limit: { mode: 'per_day', value: 1 } });
    expect(cardView(row, [], NOW, label).button.enabled).toBe(true);
    expect(cardView(row, [job('c')], NOW, label).button.enabled).toBe(false);
  });

  it('CTAB-R8: 그 챌린지의 대기열 기록이 있으면 "올리는 중"', () => {
    expect(cardView(cardRow(), [job('c')], NOW, label).uploadLabel).toBe('올리는 중');
    expect(cardView(cardRow(), [job('other')], NOW, label).uploadLabel).toBeNull();
  });

  it('CTAB-R8, REC-R14: 서버가 거부한 기록도 "올리지 못했어요"로 보여서 상세에서 지우게 한다', () => {
    expect(cardView(cardRow(), [job('c', 'rejected')], NOW, label).uploadLabel).toBe('올리지 못했어요');
  });

  it('CTAB-R8, REC-R14: 올리는 중인 기록과 못 올린 기록이 함께 있으면 못 올린 것을 먼저 알린다', () => {
    expect(cardView(cardRow(), [job('c'), job('c', 'rejected')], NOW, label).uploadLabel).toBe('올리지 못했어요');
    expect(cardView(cardRow(), [job('c'), job('c', 'stalled')], NOW, label).uploadLabel).toBe('올리지 못했어요');
  });

  it('REC-R7: 거부된 기록은 기록 제한에 넣지 않는다', () => {
    const row = cardRow({ record_limit: { mode: 'per_day', value: 1 } });
    expect(cardView(row, [job('c', 'rejected')], NOW, label).button.enabled).toBe(true);
  });

  it('CTAB-R8: 멈춘 기록은 멈춤 문구', () => {
    expect(cardView(cardRow(), [job('c', 'stalled')], NOW, label).uploadLabel).toBe('올리지 못했어요');
  });
});
