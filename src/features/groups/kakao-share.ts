// 카카오톡 초대 공유용 피드 템플릿(GRP-R5). 순수 함수라 네이티브 모듈을 불러오지 않는다.
// 네이티브 호출은 kakao-native.ts에 있다.
type Link = { webUrl: string; mobileWebUrl: string };

export type KakaoInviteTemplate = {
  content: { title: string; description: string; link: Link };
  buttons: { title: string; link: Link }[];
};

export function kakaoInviteTemplate(groupName: string, url: string): KakaoInviteTemplate {
  const link: Link = { webUrl: url, mobileWebUrl: url };
  return {
    content: {
      title: `'${groupName}' 그룹에 초대해요`,
      description: '부팅에서 함께 기록하고 서로 챙겨요.',
      link,
    },
    buttons: [{ title: '참여하기', link }],
  };
}
