import { Image, Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui';
import { lightColors, radius, space, touch } from '@/src/lib/theme';

import type { QuoteView } from './reply';
import { chatStrings as s } from './strings';

// 답장에 붙은 원래 것(CHAT-R19). 입력창 위와 말풍선 위에 같은 모양으로 작게 그린다.
// - 메시지: 보낸 사람 이름과 내용 앞부분 한 줄(사진은 "사진"). 기록: 썸네일, 이름, 챌린지 기본 제목, 촬영 시각.
// - 지워진 것·볼 수 없는 것·불러오는 중은 글만 보이고 누를 수 없다(이동 없음).
// - 입력창 위에서는 [×](onClear)로 뗀다.
export function ReplyQuote({
  view,
  onOpen,
  onClear,
}: {
  view: QuoteView;
  /** 눌러서 원래 것으로 간다(말풍선 위). 없으면 누를 수 없다 */
  onOpen?: (view: QuoteView) => void;
  /** 입력창 위: 답장 떼기 */
  onClear?: () => void;
}) {
  const clear = onClear ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={s.replyClearLabel}
      onPress={onClear}
      hitSlop={space.xs}
      style={styles.clear}
    >
      <AppText variant="heading" color={lightColors.textMuted}>
        {s.replyClear}
      </AppText>
    </Pressable>
  ) : null;

  if (view.state !== 'ok') {
    return (
      <View style={styles.row}>
        <View accessible accessibilityLabel={view.text} style={[styles.card, styles.muted]}>
          <AppText variant="caption" color={lightColors.textMuted}>
            {view.text}
          </AppText>
        </View>
        {clear}
      </View>
    );
  }

  const content =
    view.kind === 'message' ? (
      <View style={styles.text}>
        {view.name ? (
          <AppText variant="caption" weight="bold" color={lightColors.text}>
            {view.name}
          </AppText>
        ) : null}
        <AppText variant="caption" color={lightColors.textMuted}>
          {view.line}
        </AppText>
      </View>
    ) : (
      <>
        {view.thumbUrl ? (
          <Image source={{ uri: view.thumbUrl }} style={styles.thumb} resizeMode="cover" />
        ) : (
          <View style={[styles.thumb, styles.thumbEmpty]} />
        )}
        <View style={styles.text}>
          <AppText variant="caption" weight="bold" color={lightColors.text}>
            {`${view.name} · ${view.title}`}
          </AppText>
          <AppText variant="caption" color={lightColors.textMuted}>
            {view.time}
          </AppText>
        </View>
      </>
    );
  const label =
    view.kind === 'message'
      ? s.quoteMessageLabel(view.name, view.line)
      : s.quoteRecordLabel(view.name, view.title, view.time);

  return (
    <View style={styles.row}>
      {onOpen ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityHint={view.kind === 'message' ? s.quoteMessageHint : s.quoteRecordHint}
          onPress={() => onOpen(view)}
          style={({ pressed }) => [styles.card, pressed && styles.pressed]}
        >
          {content}
        </Pressable>
      ) : (
        <View accessible accessibilityLabel={label} style={styles.card}>
          {content}
        </View>
      )}
      {clear}
    </View>
  );
}

const THUMB_HEIGHT = touch.min - space.sm;

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  card: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: touch.min,
    paddingVertical: space.xs,
    paddingLeft: space.sm,
    paddingRight: space.md,
    borderLeftWidth: space.xs,
    borderLeftColor: lightColors.accent,
    borderRadius: radius.md,
    backgroundColor: lightColors.surfaceMuted,
  },
  muted: { borderLeftColor: lightColors.border },
  pressed: { backgroundColor: lightColors.accentSoft },
  text: { flexShrink: 1, gap: space.xs },
  // 기록은 가로 영상(16:9)
  thumb: { height: THUMB_HEIGHT, aspectRatio: 16 / 9, borderRadius: radius.sm },
  thumbEmpty: { backgroundColor: lightColors.border },
  clear: { minWidth: touch.min, minHeight: touch.min, alignItems: 'center', justifyContent: 'center' },
});
