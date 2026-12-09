// 간격·모서리·터치·그림자 토큰(R-06, R-13). 간격과 컨트롤 크기는 4의 배수다.
import { lightColors } from './colors';

/** 간격. screen은 화면 옆 여백 하나로 통일한 값이다(R-06). */
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48, screen: 24 } as const;

/** 모서리 둥글기(R-13, ADR-0041). panel은 큰 면, card는 카드, lg는 안쪽 조각, 버튼·칩·입력은 pill. */
export const radius = { sm: 8, md: 12, lg: 20, card: 28, panel: 32, pill: 999 } as const;

/** 터치 영역 최소(core-beliefs 4). */
export const touch = { min: 44 } as const;

/** 컨트롤 크기. recordButton은 두 중심 2(큰 촬영 버튼) 토큰이다. */
export const control = { buttonHeight: 56, recordButton: 88, recordButtonInner: 72, iconSize: 24 } as const;

/** 그림자. Android는 elevation을 쓴다. */
export const shadow = {
  card: {
    shadowColor: lightColors.text,
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  raised: {
    shadowColor: lightColors.text,
    shadowOpacity: 0.12,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
} as const;
