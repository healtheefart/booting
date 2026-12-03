import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ActivityIndicator, FlatList, View } from 'react-native';

import { AppText } from '@/components/ui';
import {
  BlockedMessageRow,
  authorLabel,
  CommentSheet,
  ContentActionsSheet,
  MessageReactionSheet,
  MessageSocialRow,
  socialKeys,
  useMessageSocial,
} from '@/src/features/social';
import { lightColors, space } from '@/src/lib/theme';

import { chatBlockKeep, setChatSenderBlocked } from './blocked';
import { isServerRow, type ChatMessage } from './message-cache';
import { MessageBubble } from './MessageBubble';
import { chatStrings as s } from './strings';
import { socialMessageIds } from './social-actions';
import { SystemMessage } from './SystemMessage';

// 메시지 목록(CHAT-R4, R6). 최신이 아래에 오는 역순 가상화 리스트. 위로 올리면 이전 대화를 불러온다.
// 내가 차단한 사람의 메시지는 행을 빼지 않고 접어서 그린다(SOC-R12). 남의 메시지를 길게 누르면 신고·차단 메뉴(SOC-R5, R6).
// 신고한 메시지는 신고 직후 캐시에서 빠지고(hideReportedInCache) 서버도 계속 숨긴다.
export function MessageList({
  groupId,
  messages,
  myId,
  nameOf,
  loadingOlder,
  onLoadOlder,
  onResend,
  onRemove,
  onOpenSystem,
  active,
}: {
  groupId: string;
  /** 최신이 앞 */
  messages: ChatMessage[];
  myId: string;
  nameOf: (userId: string | null) => string;
  loadingOlder: boolean;
  onLoadOlder: () => void;
  onResend: (id: string) => void;
  onRemove: (id: string) => void;
  onOpenSystem: (m: ChatMessage) => void;
  /** 화면에 포커스가 있을 때만 리액션·댓글 수를 읽는다(Realtime·폴링 없음) */
  active: boolean;
}) {
  // 리액션·댓글 수는 불러온 메시지 id 묶음으로 한 번에 읽는다(메시지마다 읽지 않는다, SOC-R1·R2).
  const ids = socialMessageIds(messages);
  const social = useMessageSocial(groupId, ids, myId, active);
  const batchKey = socialKeys.messageBatch(groupId);
  // 반응·댓글 시트는 목록에서 하나만 연다.
  const [sheet, setSheet] = useState<{ id: string; kind: 'react' | 'comments' } | null>(null);
  // 길게 누르기 메뉴: 신고는 그 메시지, 차단은 작성자 단위다.
  const [menu, setMenu] = useState<{ messageId: string; userId: string; name: string } | null>(null);
  // 차단 직후 채팅 캐시는 다시 읽지 않고(보내는 중 메시지 유지) 그 사람의 메시지만 접는다.
  const qc = useQueryClient();
  if (messages.length === 0) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl }}>
        <AppText color={lightColors.textMuted} style={{ textAlign: 'center' }}>
          {s.empty}
        </AppText>
      </View>
    );
  }
  return (
    <View style={{ flex: 1 }}>
      <FlatList
        inverted
        data={messages}
        keyExtractor={(m) => m.id}
        contentContainerStyle={{ paddingHorizontal: space.screen, paddingVertical: space.lg, gap: space.md }}
        keyboardShouldPersistTaps="handled"
        onEndReached={onLoadOlder}
        onEndReachedThreshold={0.3}
        ListFooterComponent={loadingOlder ? <ActivityIndicator accessibilityLabel={s.loadingOlder} /> : undefined}
        renderItem={({ item }) => {
          const mine = item.sender_id === myId;
          if (item.is_blocked_sender && !mine) {
            return <BlockedMessageRow align={item.type === 'system' ? 'center' : 'flex-start'} />;
          }
          const saved = isServerRow(item);
          const author = item.type === 'system' ? null : item.sender_id;
          const socialActions = saved
            ? {
                onReact: () => setSheet({ id: item.id, kind: 'react' }),
                onComments: () => setSheet({ id: item.id, kind: 'comments' }),
                ...(author && !mine
                  ? { onMenu: () => setMenu({ messageId: item.id, userId: author, name: nameOf(author) }) }
                  : {}),
              }
            : undefined;
          return (
            <View style={{ gap: space.xs }}>
              {item.type === 'system' ? (
                <SystemMessage message={item} onOpen={() => onOpenSystem(item)} socialActions={socialActions} />
              ) : (
                <MessageBubble
                  message={item}
                  name={
                    // 계정을 지운 작성자는 이름 대신 "탈퇴한 사용자"(SOC-R13)
                    item.author_deleted
                      ? authorLabel({ nickname: null, author_deleted: true, left_at: null })
                      : nameOf(item.sender_id)
                  }
                  mine={mine}
                  onResend={() => onResend(item.id)}
                  onRemove={() => onRemove(item.id)}
                  socialActions={socialActions}
                />
              )}
              {saved && socialActions ? (
                <MessageSocialRow
                  messageId={item.id}
                  me={myId}
                  batchKey={batchKey}
                  summary={social.data?.reactions[item.id]}
                  commentCount={social.data?.commentCounts[item.id] ?? 0}
                  align={item.type === 'system' ? 'center' : mine ? 'flex-end' : 'flex-start'}
                  onOpenReactions={socialActions.onReact}
                  onOpenComments={socialActions.onComments}
                />
              ) : null}
            </View>
          );
        }}
      />
      {sheet ? (
        <>
          <MessageReactionSheet
            messageId={sheet.id}
            me={myId}
            batchKey={batchKey}
            data={social.data}
            visible={sheet.kind === 'react'}
            onOpenComments={() => setSheet({ id: sheet.id, kind: 'comments' })}
            onClose={() => setSheet(null)}
          />
          {sheet.kind === 'comments' ? (
            <CommentSheet
              target={{ type: 'message', messageId: sheet.id }}
              me={myId}
              visible={sheet.kind === 'comments'}
              onClose={() => setSheet(null)}
            />
          ) : null}
        </>
      ) : null}
      {menu ? (
        <ContentActionsSheet
          userId={menu.userId}
          name={menu.name}
          report={{ type: 'message', id: menu.messageId }}
          visible
          keep={chatBlockKeep}
          onBlocked={(userId) => setChatSenderBlocked(qc, userId, true)}
          onClose={() => setMenu(null)}
        />
      ) : null}
    </View>
  );
}
