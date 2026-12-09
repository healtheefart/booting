import { control, space, touch } from '@/src/lib/theme';
import { tabBarHeight, tabBarPillHeight } from './tab-bar-height';

describe('tab-bar-height', () => {
  it('M10: 떠 있는 탭 바 높이는 라벨 최종 크기를 담는다', () => {
    for (const labelPx of [15, 30]) {
      const iconSize = control.iconSize;
      // 알약 안에 아이콘 + 라벨(줄 높이 1.4) + 위아래 여백이 모두 들어간다.
      const pill = tabBarPillHeight({ labelPx, iconSize });
      expect(pill).toBeGreaterThanOrEqual(iconSize + labelPx * 1.4 + space.sm * 2);
      expect(tabBarHeight({ labelPx, iconSize, bottomInset: 0 })).toBeGreaterThanOrEqual(pill);
    }
    // 라벨이 커지면 높이도 커진다.
    expect(tabBarPillHeight({ labelPx: 30, iconSize: 24 })).toBeGreaterThan(
      tabBarPillHeight({ labelPx: 15, iconSize: 24 }),
    );
  });

  it('QUALITY: 탭 바 높이는 터치 44pt 이상', () => {
    // 아주 작은 라벨·아이콘이어도 누르는 칸은 44pt 이상이다.
    expect(tabBarPillHeight({ labelPx: 1, iconSize: 1 })).toBeGreaterThanOrEqual(touch.min);
    expect(tabBarHeight({ labelPx: 1, iconSize: 1, bottomInset: 0 })).toBeGreaterThanOrEqual(touch.min);
  });

  it('M10: 아래 안전 영역만큼 띄운다', () => {
    const args = { labelPx: 15, iconSize: control.iconSize };
    const flat = tabBarHeight({ ...args, bottomInset: 0 });
    const notch = tabBarHeight({ ...args, bottomInset: 34 });
    expect(notch - flat).toBe(34);
    // 안전 영역이 없어도 알약 아래에 띄운 틈이 있다.
    expect(flat).toBeGreaterThan(tabBarPillHeight(args));
  });
});
