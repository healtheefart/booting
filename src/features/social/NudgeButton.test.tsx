import type { ReactElement } from 'react';

import { AppButton } from '@/components/ui';

import { NudgeButton } from './NudgeButton';
import { nudgeStrings } from './nudge-strings';

// 렌더러 없이 컴포넌트 함수를 직접 불러 요소를 본다(ChallengeCard.test.tsx와 같은 방식).
type El = ReactElement<Record<string, unknown>>;

const enabled = { visible: true, enabled: true, label: nudgeStrings.button };

describe('NudgeButton', () => {
  it('SOC-R3: 찌르기 버튼은 secondary이고 덮어쓰기 색이 없다', () => {
    const el = NudgeButton({ state: enabled, name: '민지', sending: false, onPress: () => {} }) as El;
    expect(el.type).toBe(AppButton);
    expect(el.props.variant).toBe('secondary');
    expect(el.props.background).toBeUndefined();
    expect(el.props.textColor).toBeUndefined();
    expect(el.props.borderColor).toBeUndefined();
    expect(el.props.label).toBe(nudgeStrings.button);
    expect(el.props.accessibilityLabel).toBe(nudgeStrings.buttonLabel('민지'));
    expect(el.props.disabled).toBe(false);
  });

  it('SOC-R10: 1시간 제한 중이면 꺼지고 상태 라벨을 그대로 보인다', () => {
    const label = nudgeStrings.cooldown(12);
    const el = NudgeButton({
      state: { visible: true, enabled: false, label },
      name: '민지',
      sending: false,
      onPress: () => {},
    }) as El;
    expect(el.props.disabled).toBe(true);
    expect(el.props.label).toBe(label);
    expect(el.props.accessibilityLabel).toBe(`${nudgeStrings.buttonLabel('민지')}, ${label}`);
  });

  it('SOC-R3: 보내는 중이면 꺼지고, 보이지 않는 상태면 그리지 않는다', () => {
    const sending = NudgeButton({ state: enabled, name: '민지', sending: true, onPress: () => {} }) as El;
    expect(sending.props.disabled).toBe(true);
    const hidden = NudgeButton({
      state: { ...enabled, visible: false },
      name: '민지',
      sending: false,
      onPress: () => {},
    });
    expect(hidden).toBeNull();
  });
});
