// 브랜드 글꼴 Wanted Sans(ADR-0041). 앱 시작 때 expo-font로 불러오고, 굵기는 글꼴 이름으로 고른다.
// Android는 굵기마다 다른 글꼴 이름이 필요해서 fontWeight는 'normal'로 두고 fontFamily로 굵기를 정한다.

export const BRAND_FONT = {
  regular: 'WantedSans-Regular',
  semibold: 'WantedSans-SemiBold',
  bold: 'WantedSans-Bold',
} as const;

/** useFonts에 넘길 글꼴 파일. 저장소에 넣은 정적 TTF만 쓴다(외부 URL에서 받지 않음). */
export const brandFontAssets: Record<string, number> = {
  [BRAND_FONT.regular]: require('../../../assets/fonts/WantedSans-Regular.ttf'),
  [BRAND_FONT.semibold]: require('../../../assets/fonts/WantedSans-SemiBold.ttf'),
  [BRAND_FONT.bold]: require('../../../assets/fonts/WantedSans-Bold.ttf'),
};

export type FontWeightName = '400' | '500' | '600' | '700' | 'normal' | 'bold';

/** 굵기를 글꼴 이름으로 바꾼다. 400·500·normal은 Regular, 600은 SemiBold, 700·bold는 Bold. */
export function resolveFont(weight: FontWeightName): { fontFamily: string; fontWeight: 'normal' } {
  const fontFamily =
    weight === '600'
      ? BRAND_FONT.semibold
      : weight === '700' || weight === 'bold'
        ? BRAND_FONT.bold
        : BRAND_FONT.regular;
  return { fontFamily, fontWeight: 'normal' };
}

/** 글꼴을 다 불러왔거나 불러오기가 실패했으면 화면을 그려도 된다(실패하면 시스템 글꼴로 계속). */
export function fontsReady(loaded: boolean, error: Error | null): boolean {
  return loaded || error !== null;
}
