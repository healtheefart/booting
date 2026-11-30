import { randomUUID } from 'expo-crypto';
import { useRef, useState } from 'react';
import { Alert, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { LoadingView, MessageView } from '@/components/state';
import { AppButton, AppText, colors, useFontSize, useMaxFontScale } from '@/components/ui';

import { commentSchema, remainingChars } from './comments';
import { ContentActionsSheet } from './ContentActionsSheet';
import { rpcErrorCode } from './flow';
import { useAddComment, useComments, useDeleteComment } from './hooks';
import { socialErrorMessage } from './errors';
import { reportStrings } from './report/strings';
import { socialStrings as s } from './strings';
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
        contentContainerStyle={{ padding: 16, gap: 16 }}
        renderItem={({ item }) => (
          <Pressable
            accessible={item.userId !== me}
            {...(item.userId !== me
              ? {
                  accessibilityActions: [{ name: 'menu', label: reportStrings.report }],
                  onAccessibilityAction: () => setMenu({ id: item.id, name: commentAuthorName(item) }),
                  onLongPress: () => setMenu({ id: item.id, name: commentAuthorName(item) }),
                }
              : {})}
            style={{ gap: 4 }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <AppText weight="bold">
                {commentAuthorName(item)}
                {item.userId === me ? s.mineSuffix : ''}
              </AppText>
              {canDeleteComment(item, me) ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={s.deleteLabel}
                  onPress={() => remove(item.id)}
                  style={{ minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}
                >
                  <AppText color={colors.error} weight="bold">
                    {s.delete}
                  </AppText>
                </Pressable>
              ) : null}
            </View>
            <AppText>{item.body}</AppText>
          </Pressable>
        )}
      />
    );
  }

  const remaining = remainingChars(text);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={close}>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: 16,
            paddingVertical: 8,
          }}
        >
          <AppText size={20} weight="bold" accessibilityRole="header">
            {s.sheetTitle}
          </AppText>
          <AppButton
            label={s.close}
            accessibilityLabel={s.closeLabel}
            background={colors.bg}
            textColor={colors.primary}
            borderColor={colors.border}
            onPress={close}
          />
        </View>
        <View style={{ flex: 1 }}>{body}</View>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={{ padding: 12, gap: 8, borderTopWidth: 1, borderTopColor: colors.border }}>
            {error ? (
              <AppText size={14} color={colors.error} accessibilityLiveRegion="polite">
                {error}
              </AppText>
            ) : null}
            <TextInput
              value={text}
              onChangeText={setText}
              maxFontSizeMultiplier={maxFontScale}
              multiline
              placeholder={s.inputPlaceholder}
              accessibilityLabel={s.inputLabel}
              style={{
                minHeight: 56,
                maxHeight: 140,
                borderWidth: 1,
                borderColor: colors.border,
                borderRadius: 12,
                padding: 12,
                fontSize: inputSize,
                color: colors.text,
              }}
            />
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <AppText
                size={14}
                color={remaining < 0 ? colors.error : colors.muted}
                accessibilityLabel={s.counterLabel(remaining)}
              >
                {s.counter(remaining)}
              </AppText>
              <AppButton
                label={add.isPending ? s.sending : s.send}
                accessibilityLabel={s.sendLabel}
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
