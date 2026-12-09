import { isLastMember, leaveConfirmBody } from './leave-confirm';
import { groupStrings } from './strings';

const m = (user_id: string, left_at: string | null = null) => ({ user_id, left_at });

describe('isLastMember', () => {
  it('GRP-R10: 다른 현재 멤버가 있으면 마지막 멤버가 아니다', () => {
    expect(isLastMember([m('me'), m('a')], 'me')).toBe(false);
  });

  it('GRP-R10: 나 말고는 나간 멤버뿐이면 마지막 멤버다', () => {
    expect(isLastMember([m('me'), m('a', '2026-12-01T00:00:00Z')], 'me')).toBe(true);
  });

  it('GRP-R23: 1대1 방에서 상대가 탈퇴해 멤버 행이 나 하나면 마지막 멤버다', () => {
    expect(isLastMember([m('me')], 'me')).toBe(true);
  });

  it('내가 현재 멤버가 아니거나 내 id를 모르면 마지막 멤버로 보지 않는다', () => {
    expect(isLastMember([m('a')], 'me')).toBe(false);
    expect(isLastMember([m('me')], null)).toBe(false);
  });
});

describe('leaveConfirmBody', () => {
  it('GRP-R10: 다른 멤버가 남아 있으면 참여 중인 챌린지도 그만둔다고 알린다', () => {
    expect(leaveConfirmBody([m('me'), m('a')], 'me')).toBe(
      '나가면 이 그룹에서 참여 중인 챌린지도 그만두게 돼요. 챌린지와 대화도 볼 수 없어요. 내가 남긴 기록은 그대로 남아요.',
    );
  });

  it('GRP-R10, GRP-R23: 내가 마지막 멤버면 대화와 기록이 지워진다고 알린다', () => {
    expect(leaveConfirmBody([m('me'), m('a', '2026-12-01T00:00:00Z')], 'me')).toBe(
      '나가면 이 대화와 기록이 모두 지워져요.',
    );
  });

  it('제목은 마지막 멤버여도 같다', () => {
    expect(groupStrings.info.leaveConfirmTitle).toBe('그룹에서 나갈까요?');
  });
});
