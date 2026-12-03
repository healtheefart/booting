import { randomUUID } from 'expo-crypto';
import { useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { LoadingView, MessageView } from '@/components/state';
import { Icon } from '@/components/icon';
import { AppButton, AppText, useFontSize, useMaxFontScale } from '@/components/ui';
import { control, lightColors, radius, shadow, space, touch } from '@/src/lib/theme';

import { commentSchema, remainingChars } from './comments';
import { ContentActionsSheet } from './ContentActionsSheet';
import { rpcErrorCode } from './flow';
import { useAddComment, useComments, useDeleteComment } from './hooks';
import { socialErrorMessage } from './errors';
import { reportStrings } from './report/strings';
import { socialStrings as s } from './strings';
import type { CommentItem } from './queries';
import type { SocialTarget } from './target';
import { canDeleteComment, canSendComment, commentAuthorName, pickCommentId } from './view';

// 댓글 시트(SOC-R2). 모달이라 화면 깊이에 세지 않는다. 쓰기·삭제는 hooks.ts, 규칙은 comments.ts·view.ts.
// 남의 댓글을 길게 누르면 신고 메뉴(SOC-R5). 신고한 댓글은 캐시에서 바로 빠지고 서버도 계속 숨긴다.
export function CommentSheet({
  target,
  me,
  visible,
  onClose,
}: {
  target: SocialTarget;
  me: string;
  visible: boolean;
  onClose: () => void;
}) {
  const query = useComments(target, true);
  const add = useAddComment(target);
  const del = useDeleteComment(target);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  // 길게 누르기 신고 메뉴를 연 댓글
  const [menu, setMenu] = useState<{ id: string; name: string } | null>(null);
  // 보내기 전에 만든 id를 같은 본문의 재시도에 쓴다(같은 댓글이 두 번 저장되지 않게). 본문이 바뀌면 새 id. 성공하면 비운다.
  const pending = useRef<{ id: string; body: string } | null>(null);

  // 닫을 때 오류를 비워, 다시 열면 지난 오류가 남아 있지 않게 한다.
  const close = () => {
    setError(null);
    onClose();
  };
  const inputSize = useFontSize(16);
  const maxFontScale = useMaxFontScale(); // 큰 글씨 × OS 배율 최종 2.0배 상한(SOC-R8)

  const valid = commentSchema.safeParse(text).success;
  const sendable = canSendComment(valid, add.isPending);

  const send = async () => {
    setError(null);
    pending.current = pickCommentId(pending.current, text, randomUUID);
    try {
      await add.mutateAsync(pending.current);
      pending.current = null;
      setText('');
    } catch (e) {
      setError(socialErrorMessage(rpcErrorCode(e)));
    }
  };

  const remove = (id: string) =>
    Alert.alert(s.deleteConfirmTitle, s.deleteConfirmMessage, [
      { text: s.deleteCancel, style: 'cancel' },
      {
        text: s.deleteConfirm,
        style: 'destructive',
        onPress: () => {
          setError(null);
          del.mutate(id, { onError: (e) => setError(socialErrorMessage(rpcErrorCode(e))) });
        },
      },
    ]);

  let body;
  if (query.isPending) {
    body = <LoadingView label={s.loading} />;
  } else if (query.isError) {
    body = (
      <MessageView
        title={s.loadFailed}
        actionLabel={s.retry}
        actionA11y={s.retryLabel}
        onAction={() => void query.refetch()}
      />
    );
  } else if (query.data.length === 0) {
    body = <MessageView title={s.empty} />;
  } else {
    body = (
      <FlatList
        data={query.data}
        keyExtractor={(c) => c.id}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => (
          <CommentLine
            item={item}
            me={me}
            onDelete={() => remove(item.id)}
            onMenu={() => setMenu({ id: item.id, name: commentAuthorName(item) })}
          />
        )}
      />
    );
  }

  const remaining = remainingChars(text);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={close}>
      <SafeAreaView style={styles.screen}>
        <View style={styles.header}>
          <AppText variant="heading" accessibilityRole="header">
            {s.sheetTitle}
          </AppText>
          <AppButton label={s.close} accessibilityLabel={s.closeLabel} variant="ghost" icon="close" onPress={close} />
        </View>
        <View style={styles.flex}>{body}</View>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.composer}>
            {error ? (
              <AppText variant="caption" color={lightColors.danger} accessibilityLiveRegion="polite">
                {error}
              </AppText>
            ) : null}
            <TextInput
              value={text}
              onChangeText={setText}
              maxFontSizeMultiplier={maxFontScale}
              multiline
              placeholder={s.inputPlaceholder}
              placeholderTextColor={lightColors.textMuted}
              accessibilityLabel={s.inputLabel}
              style={[styles.input, { fontSize: inputSize }]}
            />
            <View style={styles.composerRow}>
              <AppText
                variant="caption"
                color={remaining < 0 ? lightColors.danger : lightColors.textMuted}
                accessibilityLabel={s.counterLabel(remaining)}
              >
                {s.counter(remaining)}
              </AppText>
              <AppButton
                label={add.isPending ? s.sending : s.send}
                accessibilityLabel={s.sendLabel}
                icon="send"
                disabled={!sendable}
                onPress={() => void send()}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
      {menu ? (
        <ContentActionsSheet
          userId={null}
          name={menu.name}
          report={{ type: 'comment', id: menu.id }}
          visible
          onClose={() => setMenu(null)}
        />
      ) : null}
    </Modal>
  );
}

/**
 * 댓글 한 줄. 훅이 없는 모양 조각이다. 내 댓글이면 [삭제](확인 단계는 부르는 쪽 Alert),
 * 남의 댓글이면 길게 누르기·접근성 동작으로 신고 메뉴를 연다(SOC-R5).
 */
export function CommentLine({
  item,
  me,
  onDelete,
  onMenu,
}: {
  item: CommentItem;
  me: string;
  onDelete: () => void;
  onMenu: () => void;
}) {
  const mine = item.userId === me;
  return (
    <Pressable
      accessible={!mine}
      {...(!mine
        ? {
            accessibilityActions: [{ name: 'menu', label: reportStrings.report }],
            onAccessibilityAction: onMenu,
            onLongPress: onMenu,
          }
        : {})}
      style={styles.item}
    >
      <View style={styles.itemHead}>
        <AppText variant="label" style={styles.flex}>
          {commentAuthorName(item)}
          {mine ? s.mineSuffix : ''}
        </AppText>
        {canDeleteComment(item, me) ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={s.deleteLabel}
            onPress={onDelete}
            hitSlop={space.xs}
            style={styles.delete}
          >
            <Icon name="trash" size={space.lg + space.xs / 2} color={lightColors.danger} />
            <AppText variant="caption" weight="bold" color={lightColors.danger}>
              {s.delete}
            </AppText>
          </Pressable>
        ) : null}
      </View>
      <AppText variant="body">{item.body}</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: lightColors.background },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: space.screen,
    paddingRight: space.sm,
    paddingVertical: space.sm,
  },
  list: { paddingHorizontal: space.screen, paddingVertical: space.md, gap: space.lg },
  item: { gap: space.xs },
  itemHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  delete: {
    minWidth: touch.min,
    minHeight: touch.min,
    paddingHorizontal: space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
    borderRadius: radius.pill,
  },
  composer: {
    gap: space.sm,
    padding: space.md,
    paddingHorizontal: space.screen,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    backgroundColor: lightColors.surface,
    ...shadow.raised,
  },
  input: {
    minHeight: control.buttonHeight,
    maxHeight: 140,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: lightColors.surfaceMuted,
    color: lightColors.text,
  },
  composerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
});
