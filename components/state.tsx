import { ActivityIndicator, View } from 'react-native';
import { AppButton, AppText, colors } from '@/components/ui';

// 목록·상세 화면 공용: 불러오는 중, 불러오기 실패(다시 시도), 빈 목록 안내. 문구는 부르는 쪽이 넘긴다.

export function LoadingView({ label }: { label: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <ActivityIndicator accessibilityLabel={label} />
    </View>
  );
}

export function MessageView({
  title,
  body,
  actionLabel,
  actionA11y,
  onAction,
}: {
  title: string;
  body?: string;
  actionLabel?: string;
  actionA11y?: string;
  onAction?: () => void;
}) {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 }}>
      <AppText size={20} weight="bold" style={{ textAlign: 'center' }}>
        {title}
      </AppText>
      {body ? (
        <AppText color={colors.muted} style={{ textAlign: 'center' }}>
          {body}
        </AppText>
      ) : null}
      {actionLabel && onAction ? (
        <AppButton label={actionLabel} accessibilityLabel={actionA11y ?? actionLabel} onPress={onAction} />
      ) : null}
    </View>
  );
}
