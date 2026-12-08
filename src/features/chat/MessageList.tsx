import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, FlatList, View } from 'react-native';

import { AppText } from '@/components/ui';
import { NoteMessage, NoteReplyMessage, useNoteNow, type NoteDetail, type NoteDetails } from '@/src/features/notes';
import {
  BlockedMessageRow,
  authorLabel,
  ContentActionsSheet,
  MessageReactionSheet,
  MessageSocialRow,
  socialKeys,
  useMessageSocial,
} from '@/src/features/social';
import { lightColors, radius, space } from '@/src/lib/theme';

import { chatBlockKeep, setChatSenderBlocked } from './blocked';
import { isServerRow, type ChatMessage } from './message-cache';
import { MessageBubble } from './MessageBubble';
import type { ReplyTarget } from './reply';
import { chatStrings as s } from './strings';
import { socialAccessibility, socialMessageIds } from './social-actions';
import { SystemMessage } from './SystemMessage';

// 메시지 목록(CHAT-R4, R6). 최신이 아래에 오는 역순 가상화 리스트. 위로 올리면 이전 대화를 불러온다.
// 내가 차단한 사람의 메시지는 행을 빼지 않고 접어서 그린다(SOC-R12). 남의 메시지를 길게 누르면 신고·차단 메뉴(SOC-R5, R6).
// 신고한 메시지는 신고 직후 캐시에서 빠지고(hideReportedInCache) 서버도 계속 숨긴다.
// 저장된 메시지는 내 것·안내 메시지도 길게 눌러 [답장]을 고른다(CHAT-R19). 답장 메시지는 말풍선 위에 원래 것(renderQuote)을 보인다.
// 붙은 메시지를 누르면 화면(ChatRoom)이 그 위치까지 불러온 뒤 jumpTo를 주고, 여기서 그 행으로 스크롤하고 highlightId 행을 잠깐 강조한다.
// 쪽지·쪽지 답장(CHAT-R16)은 features/notes가 그린다. 쪽지 상태 시각은 보이는 쪽지의 가장 가까운 만료 시각에 한 번 바뀐다(useNoteNow, 폴링 없음). 차단 접기는 종류 분기보다 먼저라 차단한 사람의 쪽지는 접히고 [답장하기]가 없다(NOTE-R12).

/** 쪽지 표시에 필요한 것(ChatRoom이 읽어 넘긴다) */
export type ChatNotes = NoteDetails & {
  /** 내 차단 목록. 쪽지 보낸 사람을 차단했으면 답장 메시지에 원래 쪽지 글을 보이지 않는다 */
  blockedIds: ReadonlySet<string>;
  /** [답장하기] → 답장 촬영 화면(NOTE-R5) */
  onReply?: (noteId: string) => void;
};

/** 길게 누르기 메뉴: 신고는 그 메시지, 차단은 작성자 단위다. 내 메시지·안내 메시지는 [답장]만 */
type Menu = { messageId: string; userId: string | null; name: string; report: boolean };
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
  onReply,
  renderQuote,
  jumpTo,
  highlightId,
  notes,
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
  /** 화면에 포커스가 있을 때만 리액션을 읽는다(Realtime·폴링 없음) */
  active: boolean;
  /** [답장]을 골랐다(CHAT-R19) */
  onReply: (target: ReplyTarget) => void;
  /** 답장 메시지 위에 붙은 원래 것. 답장이 아니면 null */
  renderQuote?: (m: ChatMessage) => ReactNode;
  /** 이 메시지로 스크롤한다(seq가 바뀔 때마다) */
  jumpTo?: { id: string; seq: number } | null;
  /** 잠깐 강조할 메시지 */
  highlightId?: string | null;
  /** 쪽지 상세. 없으면 쪽지 글만 보인다 */
  notes?: ChatNotes;
}) {
  // 리액션은 불러온 메시지 id 묶음으로 한 번에 읽는다(메시지마다 읽지 않는다, SOC-R1).
  const ids = socialMessageIds(messages);
  const social = useMessageSocial(groupId, ids, myId, active);
  const batchKey = socialKeys.messageBatch(groupId);
  // 반응 시트는 목록에서 하나만 연다(열린 메시지 id).
  const [sheet, setSheet] = useState<string | null>(null);
  const [menu, setMenu] = useState<Menu | null>(null);
  const listRef = useRef<FlatList<ChatMessage>>(null);
  // 만료되면 [답장하기]를 빼고 "답장 시간이 지났어요"를 보이게 다시 그린다
  const noteNow = useNoteNow(messages.map((m) => (m.note_id ? notes?.details[m.note_id] : undefined)));
  const jumpSeq = jumpTo?.seq;
  const jumpIndex = jumpTo ? messages.findIndex((m) => m.id === jumpTo.id) : -1;
  useEffect(() => {
    if (jumpSeq === undefined || jumpIndex < 0) return;
    listRef.current?.scrollToIndex({ index: jumpIndex, viewPosition: 0.5, animated: true });
    // jumpSeq가 바뀔 때만 스크롤한다(새 메시지로 index가 바뀌어도 다시 움직이지 않는다)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jumpSeq]);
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
        ref={listRef}
        inverted
        data={messages}
        extraData={noteNow}
        keyExtractor={(m) => m.id}
        contentContainerStyle={{ paddingHorizontal: space.screen, paddingVertical: space.lg, gap: space.md }}
        keyboardShouldPersistTaps="handled"
        onEndReached={onLoadOlder}
        onEndReachedThreshold={0.3}
        ListFooterComponent={loadingOlder ? <ActivityIndicator accessibilityLabel={s.loadingOlder} /> : undefined}
        // 아직 그리지 않은 먼 행: 대략 위치로 옮긴 뒤 다시 맞춘다
        onScrollToIndexFailed={(info) => {
          listRef.current?.scrollToOffset({ offset: info.averageItemLength * info.index, animated: false });
          setTimeout(
            () => listRef.current?.scrollToIndex({ index: info.index, viewPosition: 0.5, animated: true }),
            SCROLL_RETRY_MS,
          );
        }}
        renderItem={({ item }) => {
          const mine = item.sender_id === myId;
          if (item.is_blocked_sender && !mine) {
            return <BlockedMessageRow align={item.type === 'system' ? 'center' : 'flex-start'} />;
          }
          const saved = isServerRow(item);
          const author = item.type === 'system' ? null : item.sender_id;
          const other = author !== null && !mine;
          const openMenu = () =>
            setMenu({
              messageId: item.id,
              userId: other ? author : null,
              name: other ? nameOf(author) : '',
              report: other,
            });
          const socialActions = saved
            ? {
                onReact: () => setSheet(item.id),
                onReply: () => onReply({ kind: 'message', id: item.id }),
                onLongPress: openMenu,
                ...(other ? { onMenu: openMenu } : {}),
              }
            : undefined;
          const quote = renderQuote?.(item) ?? null;
          // 계정을 지운 작성자는 이름 대신 "탈퇴한 사용자"(SOC-R13)
          const authorName = item.author_deleted
            ? authorLabel({ nickname: null, author_deleted: true, left_at: null })
            : nameOf(item.sender_id);
          const pressProps = socialActions
            ? { ...socialAccessibility(socialActions), onLongPress: socialActions.onLongPress }
            : undefined;
          const detail = item.note_id ? notes?.details[item.note_id] : undefined;
          return (
            <View
              style={[
                { gap: space.xs, borderRadius: radius.md },
                item.id === highlightId ? { backgroundColor: lightColors.accentSoft } : null,
              ]}
            >
              {item.type === 'system' ? (
                <SystemMessage message={item} onOpen={() => onOpenSystem(item)} socialActions={socialActions} />
              ) : item.type === 'note' ? (
                <NoteMessage
                  message={item}
                  senderName={authorName}
                  myId={myId}
                  nameOf={nameOf}
                  detail={detail}
                  now={noteNow}
                  {...(notes?.onReply ? { onReply: notes.onReply } : {})}
                  {...(pressProps ? { pressProps } : {})}
                />
              ) : item.type === 'note_reply' ? (
                <NoteReplyMessage
                  message={item}
                  senderName={authorName}
                  mine={mine}
                  detail={detail}
                  videoUrl={videoUrlOf(detail, item.sender_id, notes)}
                  hideNoteBody={detail !== undefined && (notes?.blockedIds.has(detail.senderId) ?? false)}
                  {...(pressProps ? { pressProps } : {})}
                />
              ) : (
                <MessageBubble
                  message={item}
                  name={authorName}
                  mine={mine}
                  onResend={() => onResend(item.id)}
                  onRemove={() => onRemove(item.id)}
                  socialActions={socialActions}
                  quote={quote}
                />
              )}
              {saved && socialActions ? (
                <MessageSocialRow
                  messageId={item.id}
                  me={myId}
                  batchKey={batchKey}
                  summary={social.data?.reactions[item.id]}
                  align={item.type === 'system' ? 'center' : mine ? 'flex-end' : 'flex-start'}
                  onOpenReactions={socialActions.onReact}
                />
              ) : null}
            </View>
          );
        }}
      />
      {sheet ? (
        <MessageReactionSheet
          messageId={sheet}
          me={myId}
          batchKey={batchKey}
          data={social.data}
          visible
          onClose={() => setSheet(null)}
        />
      ) : null}
      {menu ? (
        <ContentActionsSheet
          userId={menu.userId}
          name={menu.name}
          report={menu.report ? { type: 'message', id: menu.messageId } : undefined}
          visible
          keep={chatBlockKeep}
          onBlocked={(userId) => setChatSenderBlocked(qc, userId, true)}
          onReply={() => onReply({ kind: 'message', id: menu.messageId })}
          onClose={() => setMenu(null)}
        />
      ) : null}
    </View>
  );
}

/** 먼 행으로 스크롤이 실패했을 때 다시 맞추기까지 기다리는 시간 */
const SCROLL_RETRY_MS = 300;

/** 답장 메시지의 영상 서명 URL. 영상 경로가 없거나(보관 만료) 아직 받지 못했으면 undefined */
function videoUrlOf(detail: NoteDetail | undefined, replierId: string | null, notes: ChatNotes | undefined) {
  const path = detail?.recipients.find((r) => r.recipientId === replierId)?.videoPath;
  return path ? notes?.videoUrls[path] : undefined;
}
