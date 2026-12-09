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
    // GRP-R13: 내보내기 확인 본문
    expect(groupStrings.info.kickConfirmBody('엄마')).toBe(
      '내보내면 엄마님이 이 그룹에서 참여 중인 챌린지도 그만두게 돼요. 남긴 메시지와 기록은 그대로 남아요.',
    );
    expect(groupStrings.info.transferConfirmTitle('엄마')).toBe('엄마님에게 방장을 넘길까요?');
    expect(groupStrings.bans.unbanLabel('엄마')).toBe('엄마 다시 들어올 수 있게 하기');
    expect(groupStrings.home.deleted).toBe('이 그룹에 들어갈 수 없어요');
    expect(groupStrings.home.period('2026-11-26', '2026-12-25')).toBe('11/26 ~ 12/25');
    expect(groupStrings.home.itemLabel('운동', '인증형', '11/26 ~ 12/25')).toBe('운동, 인증형 챌린지, 11/26 ~ 12/25');
    expect(groupStrings.home.types).toEqual({ proof: '인증형', budget: '예산형', accumulate: '누적형' });
  });
});
