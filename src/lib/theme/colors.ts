// 색 역할(MOBILE-DESIGN.md "색 역할", ADR-0041 로고 색). 화면은 hex를 직접 쓰지 않고 역할 이름으로 쓴다.

/**
 * 색 역할 이름. 다크 모드는 이 역할 구조만 준비하고 출시하지 않는다(설계 7장).
 * 다크 모드를 낼 때 같은 타입의 `darkColors`를 더하면 화면 코드는 바꾸지 않아도 된다.
 */
export type ColorRoles = {
  /** 화면 바탕(따뜻한 밝은 바탕, 흰 카드 더미 피하기) */
  background: string;
  /** 카드·시트 */
  surface: string;
  /** 눌린 면, 보조 면, 입력창 바탕 */
  surfaceMuted: string;
  /** 본문(로고 글자 남색) */
  text: string;
  /** 보조 글 */
  textMuted: string;
  /** 주 버튼·고른 탭·선택 상태(잉크색) */
  accent: string;
  /** accent 위 글자 */
  onAccent: string;
  /** 선택 배경, 일부 채운 날짜 칸. tintBlue와 같은 값(옛 이름) */
  accentSoft: string;
  /** 로고 파랑: 내 말풍선, 보내기, 진행 채움. 글자로 쓸 때는 surface 위에만(background 위 4.13) */
  brand: string;
  /** brand 위 글자 */
  onBrand: string;
  /** 노란 반짝임. 아주 작은 그래픽 포인트에만, 글자에 쓰지 않음 */
  sparkle: string;
  /** 옅은 파랑 면(큰 묶음, 아바타 바탕) */
  tintBlue: string;
  /** 옅은 코랄 면 */
  tintCoral: string;
  /** 옅은 노랑 면 */
  tintSun: string;
  /** 쌓인 기록 채움(날짜 칸·진행 막대). 그래픽 색이라 글자 색으로 쓰지 않고, 그 위에 글자를 두지 않는다 */
  fill: string;
  /** 빈 진행 막대·빈 날짜 칸 */
  track: string;
  /** 촬영(기록) 버튼. 촬영 화면 셔터 전용(로고 코랄을 흰 글자 4.5:1이 되게 짙게) */
  record: string;
  /** record 위 글자·아이콘 */
  onRecord: string;
  /** 구분선(장식) */
  border: string;
  /** 오류 글·삭제 */
  danger: string;
  /** danger 위 글자 */
  onDanger: string;
  /** 완료 표시 글 */
  success: string;
  /** 카카오 로그인 가이드 색(바꾸지 않음) */
  kakao: string;
  /** 카카오 로그인 가이드 글자색 */
  kakaoText: string;
};

export const lightColors: ColorRoles = {
  background: '#F5F4F0',
  surface: '#FFFFFF',
  surfaceMuted: '#EFEEEA',
  text: '#192C48',
  // 남색 62% 상당(#707C8E)이 4.5:1을 못 넘어 같은 색상에서 명도만 낮춘 값
  textMuted: '#5C6674',
  accent: '#192C48',
  onAccent: '#FFFFFF',
  accentSoft: '#DCE6FC',
  brand: '#2F6FED',
  onBrand: '#FFFFFF',
  sparkle: '#FFC72C',
  tintBlue: '#DCE6FC',
  tintCoral: '#FFDCD2',
  tintSun: '#FFEDB8',
  fill: '#2F6FED',
  track: '#E7E5DF',
  // 로고 코랄 #F0603F가 흰 글자 4.5:1·바탕 3:1을 못 넘어 같은 색상에서 명도만 낮춘 값
  record: '#DE3711',
  onRecord: '#FFFFFF',
  border: '#DDDBD4',
  danger: '#B42318',
  onDanger: '#FFFFFF',
  success: '#2F6B2A',
  kakao: '#FEE500',
  kakaoText: '#191919',
};

/**
 * 글자로 쓰이는 모든 색 조합(글자, 배경). 테스트가 모두 4.5:1 이상인지 확인한다.
 * 여기 없는 조합에는 글자를 두지 않는다. 예: background 위 brand 글자는 4.13이라 넣지 않았다(surface 위에만).
 * sparkle은 글자에 쓰지 않으므로 넣지 않는다.
 */
export const textPairs: readonly (readonly [fg: keyof ColorRoles, bg: keyof ColorRoles])[] = [
  ['text', 'background'],
  ['text', 'surface'],
  ['text', 'surfaceMuted'],
  ['text', 'accentSoft'],
  ['textMuted', 'background'],
  ['textMuted', 'surface'],
  ['textMuted', 'surfaceMuted'],
  ['textMuted', 'accentSoft'],
  ['text', 'tintBlue'],
  ['text', 'tintCoral'],
  ['text', 'tintSun'],
  ['textMuted', 'tintBlue'],
  ['textMuted', 'tintCoral'],
  ['textMuted', 'tintSun'],
  ['onBrand', 'brand'],
  ['brand', 'surface'],
  ['accent', 'background'],
  ['accent', 'surface'],
  ['accent', 'accentSoft'],
  ['onAccent', 'accent'],
  ['onRecord', 'record'],
  ['danger', 'background'],
  ['danger', 'surface'],
  ['danger', 'accentSoft'],
  ['onDanger', 'danger'],
  ['success', 'background'],
  ['success', 'surface'],
  ['kakaoText', 'kakao'],
];

/**
 * 촬영 화면(카메라 미리보기 위) 전용 색. 카메라 화면은 밝기를 알 수 없어서 글자·버튼은 늘 어둠막 위에 둔다(R-09).
 * 어둠막(`scrim`)은 `#rrggbbaa`이고, 가장 밝은 화면(흰색) 위에서도 흰 글자 대비가 4.5:1 이상인지 테스트가 확인한다.
 */
export const cameraColors = {
  /** 카메라 뒤 바탕, 영상 미리보기 바탕 */
  stage: '#000000',
  /** 카메라 위 글자·아이콘·촬영 버튼 테두리 */
  onCamera: '#FFFFFF',
  /** 카메라 위 글자·버튼 뒤 반투명 어둠막(검정 60%) */
  scrim: '#00000099',
  /** 촬영 진행 막대의 빈 칸(흰색 35%) */
  track: '#FFFFFF59',
} as const;
