import { kakaoInviteTemplate } from './kakao-share';

describe('kakaoInviteTemplate', () => {
  it("GRP-R5: 카카오 템플릿 버튼 '참여하기'와 링크", () => {
    const url = 'https://booting.example/invite/aB3dE5fG7hJ9';
    const t = kakaoInviteTemplate('우리 가족', url);
    expect(t.content.title).toContain('우리 가족');
    expect(t.content.link).toEqual({ webUrl: url, mobileWebUrl: url });
    expect(t.buttons).toHaveLength(1);
    expect(t.buttons?.[0]?.title).toBe('참여하기');
    expect(t.buttons?.[0]?.link).toEqual({ webUrl: url, mobileWebUrl: url });
  });
});
