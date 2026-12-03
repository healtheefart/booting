import { groupStrings } from './strings';

describe('groupStrings', () => {
  it('GRP-R2, R6, R9: 이름과 숫자가 들어가는 문구를 만든다', () => {
    expect(groupStrings.list.itemLabel('가족')).toBe('가족 그룹 열기');
    expect(groupStrings.info.members(3)).toBe('멤버 3명');
    expect(groupStrings.info.avatarLabel('엄마')).toBe('엄마 프로필 사진');
    expect(groupStrings.invite.groupLine('가족')).toContain('가족');
    expect(groupStrings.invite.countLine(5)).toContain('5명');
    expect(groupStrings.info.memberMenuLabel('엄마')).toContain('엄마');
    expect(groupStrings.info.kickConfirmTitle('엄마')).toBe('엄마님을 내보낼까요?');
    expect(groupStrings.info.transferConfirmTitle('엄마')).toBe('엄마님에게 방장을 넘길까요?');
    expect(groupStrings.bans.unbanLabel('엄마')).toBe('엄마 다시 들어올 수 있게 하기');
    expect(groupStrings.home.deleted).toBe('삭제된 그룹이에요');
    expect(groupStrings.home.period('2026-11-01', '2026-11-30')).toBe('2026-11-01 ~ 2026-11-30');
    expect(groupStrings.home.itemLabel('운동', '인증', '기간')).toBe('운동, 인증 챌린지, 기간');
  });
});
