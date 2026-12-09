import * as theme from './index';
import { control, radius, shadow, space, touch } from './spacing';

describe('spacing', () => {
  it('디자인: 간격 토큰은 모두 4의 배수', () => {
    for (const value of Object.values(space)) expect(value % 4).toBe(0);
    for (const value of Object.values(control)) expect(value % 4).toBe(0);
  });

  it('QUALITY: touch.min은 44 이상', () => {
    expect(touch.min).toBeGreaterThanOrEqual(44);
    // 두 중심 2: 큰 촬영 버튼과 주 버튼도 터치 최소보다 크다
    expect(control.recordButton).toBeGreaterThan(touch.min);
    expect(control.buttonHeight).toBeGreaterThanOrEqual(touch.min);
  });

  it('디자인: 모서리는 6단계, 그림자는 Android elevation 포함', () => {
    expect(Object.keys(radius)).toHaveLength(6);
    expect(shadow.card.elevation).toBeGreaterThan(0);
    expect(shadow.raised.elevation).toBeGreaterThan(shadow.card.elevation);
  });

  it('M10: space.screen 24, radius.panel 32·card 28·lg 20', () => {
    expect(space.screen).toBe(24);
    expect(radius.panel).toBe(32);
    expect(radius.card).toBe(28);
    expect(radius.lg).toBe(20);
  });

  it('디자인: index는 모든 토큰을 다시 내보냄', () => {
    expect(theme.space).toBe(space);
    expect(theme.lightColors.background).toBeDefined();
    expect(typeof theme.contrastRatio).toBe('function');
    expect(typeof theme.textVariantStyle).toBe('function');
    expect(theme.textPairs.length).toBeGreaterThan(0);
    expect(typeof theme.resolveFont).toBe('function');
    expect(typeof theme.fontsReady).toBe('function');
    expect(theme.BRAND_FONT.regular).toBeDefined();
    expect(theme.brandFontAssets).toBeDefined();
    expect(theme.motion.pressScale).toBeDefined();
    expect(typeof theme.motionDuration).toBe('function');
  });
});
