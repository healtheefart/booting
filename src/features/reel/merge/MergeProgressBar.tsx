import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FillBar } from '@/components/fill-bar';
import { AppButton, AppText } from '@/components/ui';
import { lightColors, radius, shadow, space, touch } from '@/src/lib/theme';

import { useMergeBar } from './use-merge-runner';

/**
 * 전역 합치기 바(MY-R6). 앱 루트에서 화면 묶음 위쪽 줄로 놓는다(위에 덮지 않고 아래 화면을 밀어내므로
 * 뒤로 버튼·탭 전환·하단 탭 바가 가려지지 않는다).
 * 진행률 %, [취소], 준비되면 [저장] [공유], 끝나면 안내, 실패하면 오류와 [다시 시도]. 보여 줄 값은 barView가 정한다.
 * 진행 막대는 쌓인 양 막대(FillBar, track 위 fill)와 같은 모양이고, 읽기는 바깥 progressbar 레이블이 한다.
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
      style={[styles.root, { paddingTop: insets.top + space.sm }]}
    >
      <View style={[styles.card, { borderColor: isError ? lightColors.danger : lightColors.border }]}>
        <View
          accessible
          accessibilityRole={view.percent === null ? 'text' : 'progressbar'}
          accessibilityLabel={view.a11y}
          style={styles.status}
        >
          <View style={styles.titleRow}>
            <AppText variant="label" color={isError ? lightColors.danger : lightColors.text} style={styles.flex}>
              {view.text}
            </AppText>
            {view.percentLabel ? <AppText variant="label">{view.percentLabel}</AppText> : null}
          </View>
          {view.percent !== null ? <FillBar ratio={view.percent / 100} /> : null}
          {view.notice ? (
            <AppText variant="caption" color={lightColors.textMuted}>
              {view.notice}
            </AppText>
          ) : null}
        </View>
        {view.buttons.length > 0 ? (
          <View style={styles.buttons}>
            {view.buttons.map((b, i) => (
              <AppButton
                key={b.id}
                label={b.label}
                accessibilityLabel={b.a11y}
                variant={i === 0 && b.id !== 'close' ? 'primary' : 'secondary'}
                onPress={() => void onPress(b.id)}
                style={styles.button}
              />
            ))}
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { paddingBottom: space.sm, paddingHorizontal: space.md, backgroundColor: lightColors.background },
  card: {
    backgroundColor: lightColors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    padding: space.md,
    gap: space.sm,
    ...shadow.raised,
  },
  status: { gap: space.sm },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', gap: space.sm },
  flex: { flex: 1 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  button: { minHeight: touch.min },
});
