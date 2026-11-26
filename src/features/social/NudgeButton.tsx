import { AppButton, colors } from '@/components/ui';

import type { NudgeButtonState } from './nudge';
import { nudgeStrings } from './nudge-strings';

// 참여자 행의 찌르기 버튼(SOC-R3, R10). 상태는 nudgeButtonState가 정한다.
// 오늘 기록한 사람·1시간 제한 중이면 꺼진 버튼에 이유를 보여 주고, 예산형이면 그리지 않는다.
export function NudgeButton({
  state,
  name,
  sending,
  onPress,
}: {
  state: NudgeButtonState;
  name: string;
  sending: boolean;
  onPress: () => void;
}) {
  if (!state.visible) return null;
  const a11y = state.enabled ? nudgeStrings.buttonLabel(name) : `${nudgeStrings.buttonLabel(name)}, ${state.label}`;
  return (
    <AppButton
      label={state.label}
      accessibilityLabel={a11y}
      disabled={!state.enabled || sending}
      background={colors.bg}
      textColor={colors.primary}
      borderColor={colors.primary}
      onPress={onPress}
    />
  );
}
