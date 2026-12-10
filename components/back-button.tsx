import { CircleButton } from '@/components/ui';

// 화면 머리 왼쪽 위 뒤로 버튼(C-003, R-01). 보이는 글자 없이 back 아이콘만 두고 접근성 레이블을 따로 받는다.
// 모양은 44pt 동그라미 버튼(ADR-0041). 이름과 prop은 예전 그대로다.
export function BackButton({ accessibilityLabel, onPress }: { accessibilityLabel: string; onPress: () => void }) {
  return <CircleButton icon="back" accessibilityLabel={accessibilityLabel} onPress={onPress} />;
}
