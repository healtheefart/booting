import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppButton, AppText, colors } from '@/components/ui';

import { useMergeBar } from './use-merge-runner';

/**
 * 전역 합치기 바(MY-R6). 앱 루트에서 화면 묶음 위쪽 줄로 놓는다(위에 덮지 않고 아래 화면을 밀어내므로
 * 뒤로 버튼·탭 전환·하단 탭 바가 가려지지 않는다).
 * 진행률 %, [취소], 준비되면 [저장] [공유], 끝나면 안내, 실패하면 오류와 [다시 시도]. 보여 줄 값은 barView가 정한다.
 */
export function MergeProgressBar() {
  const { view, onPress } = useMergeBar();
  const insets = useSafeAreaInsets();
  if (view === null) return null;
  const isError = view.tone === 'error';

  return (
    <View
      accessible={false}
      accessibilityLiveRegion="polite"
      style={{ paddingTop: insets.top + 8, paddingBottom: 8, paddingHorizontal: 12, backgroundColor: colors.bg }}
    >
      <View
        style={{
          backgroundColor: colors.bg,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: isError ? colors.error : colors.border,
          padding: 12,
          gap: 8,
          elevation: 4,
          shadowColor: '#000',
          shadowOpacity: 0.15,
          shadowRadius: 6,
          shadowOffset: { width: 0, height: 2 },
        }}
      >
        <View
          accessible
          accessibilityRole={view.percent === null ? 'text' : 'progressbar'}
          accessibilityLabel={view.a11y}
          style={{ gap: 6 }}
        >
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
            <AppText weight="bold" color={isError ? colors.error : colors.text} style={{ flex: 1 }}>
              {view.text}
            </AppText>
            {view.percentLabel ? <AppText weight="bold">{view.percentLabel}</AppText> : null}
          </View>
          {view.percent !== null ? (
            <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.border, overflow: 'hidden' }}>
              <View style={{ width: `${view.percent}%`, height: 8, backgroundColor: colors.primary }} />
            </View>
          ) : null}
          {view.notice ? <AppText color={colors.muted}>{view.notice}</AppText> : null}
        </View>
        {view.buttons.length > 0 ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {view.buttons.map((b, i) => (
              <AppButton
                key={b.id}
                label={b.label}
                accessibilityLabel={b.a11y}
                background={i === 0 && b.id !== 'close' ? colors.primary : colors.bg}
                textColor={i === 0 && b.id !== 'close' ? colors.onPrimary : colors.primary}
                borderColor={colors.primary}
                onPress={() => void onPress(b.id)}
                style={{ minHeight: 44 }}
              />
            ))}
          </View>
        ) : null}
      </View>
    </View>
  );
}
