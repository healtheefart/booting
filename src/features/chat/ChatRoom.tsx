import { useQueryClient } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { LoadingView, MessageView } from '@/components/state';
import { AppText } from '@/components/ui';
import { NoteComposer, sendNote, useNoteDetails, type NoteSendResult } from '@/src/features/notes';
import { useBlockedIds } from '@/src/features/social';
import { getSupabase } from '@/src/lib/supabase';
import { lightColors, space } from '@/src/lib/theme';

import { Composer } from './Composer';
import type { ChatMessage } from './message-cache';
import { flattenPages, nextPageParam, type MessagePages } from './message-pages';
import { MessageList } from './MessageList';
import { pickChatPhoto } from './photo/native-picker';
import { resolveSystemRoute } from './queries';
import { chatKeys } from './queryKeys';
import { findOrLoad, quoteView, refOfTarget, replyRefOf, type QuoteView, type ReplyTarget } from './reply';
import { ReplyQuote } from './ReplyQuote';
import { chatStrings as s } from './strings';
import { useReplyLookup } from './use-reply-lookup';
import { useChatMessages } from './use-chat-messages';
import { useChatRealtime } from './use-chat-realtime';
import { useSendMessage } from './use-send-message';
import { useMarkRead } from './use-unread-counts';
import { useViewingChat } from './viewing-store';

// 그룹 채팅(CHAT-R1~R6, R8, R12). 그룹 홈의 [채팅] 구분에 들어간다.
// 열려 있는 동안: Realtime 구독. 화면 포커스가 있는 동안: 읽음 갱신(5초에 한 번), 보고 있는 그룹 표시(같은 그룹 알림 숨김).
// 이동은 화면(app/)이 한다(`onNavigate`).
// 답장(CHAT-R19): [답장]을 고르면 입력창 위에 붙이고, 보내면 떼어 낸다. 붙은 것(reply)은 화면이 가진다(기록 [답장]으로 채팅을 열 때 화면이 넣는다).
// 붙은 메시지를 누르면 그 위치까지 이전 대화를 불러와 스크롤하고 잠깐 강조한다. 붙은 기록을 누르면 그 하루 영상을 그 클립부터 연다.
// 쪽지(NOTE-R1, CHAT-R16): `notes`를 넘기면 입력창에 [쪽지]를 두고 작성 창을 연다. 보이는 쪽지의 상세는 포커스일 때만 한 번에 읽는다.
// 보내기가 닫힌 1대1 방(direct_closed)으로 막히면 메시지 보내기와 같이 onSendError로 화면이 방 정보를 다시 읽게 한다.

/** 찾은 메시지를 강조하는 시간 */
const HIGHLIGHT_MS = 2000;

export function ChatRoom({
  groupId,
  myId,
  nameOf,
  onNavigate,
  reply,
  onReplyChange,
  closedNotice,
  onSendError,
  notes,
}: {
  groupId: string;
  myId: string;
  nameOf: (userId: string | null) => string;
  onNavigate: (path: string) => void;
  /** 입력창 위에 붙은 답장 대상. 화면(그룹 홈)이 가진다: 하루 영상·멤버별 하루 목록의 기록 [답장]도 여기로 온다 */
  reply: ReplyTarget | null;
  onReplyChange: (reply: ReplyTarget | null) => void;
  /** 있으면 입력칸 대신 이 안내를 보인다(닫힌 1대1 방, GRP-R23) */
  closedNotice?: string | null;
  /** 보내기 실패 오류(닫힌 1대1 방 42501을 화면이 알아채게) */
  onSendError?: (e: unknown) => void;
  /** 쪽지 연결. 없으면 [쪽지] 버튼이 없다 */
  notes?: {
    /** 1대1 방이면 받는 사람 고르기가 없다 */
    direct: boolean;
    /** 받는 사람으로 고를 수 있는 현재 멤버(나·나간 사람 제외) */
    members: { id: string; name: string }[];
    /** [답장하기] → 답장 촬영 화면 */
    onOpenReply: (noteId: string) => void;
  };
}) {
  const query = useChatMessages(groupId);
  const sender = useSendMessage(groupId, myId, onSendError);
  // 채팅 위에 다른 화면(챌린지 상세, 그룹 정보 등)이 열려 있으면 보는 중이 아니다(읽음 갱신·알림 숨김 안 함)
  const focused = useIsFocused();
  const touchRead = useMarkRead(groupId, focused);
  useChatRealtime(groupId, touchRead, query.isSuccess);
  useViewingChat(groupId, focused);
  const [notice, setNotice] = useState<string | null>(null);
  const qc = useQueryClient();
  const [jump, setJump] = useState<{ id: string; seq: number } | null>(null);
  const [highlight, setHighlight] = useState<string | null>(null);
  const messages = flattenPages(query.data);
  const lookup = useReplyLookup(groupId, messages, reply, nameOf);
  const noteData = useNoteDetails(groupId, messages, focused);
  const blockedIds = useBlockedIds();
  const [composingNote, setComposingNote] = useState(false);

  useEffect(() => {
    if (highlight === null) return;
    const timer = setTimeout(() => setHighlight(null), HIGHLIGHT_MS);
    return () => clearTimeout(timer);
  }, [highlight, jump?.seq]);

  if (query.isPending) return <LoadingView label={s.loading} />;
  if (query.isError) {
    return (
      <MessageView
        title={s.loadFailed}
        actionLabel={s.retry}
        actionA11y={s.retryLabel}
        onAction={() => void query.refetch()}
      />
    );
  }

  const openSystem = async (m: ChatMessage) => {
    setNotice(null);
    try {
      const path = await resolveSystemRoute(getSupabase(), m);
      if (path) onNavigate(path);
      else setNotice(s.recordGone);
    } catch {
      setNotice(s.loadFailed);
    }
  };

  const jumpToMessage = async (id: string) => {
    setNotice(null);
    const key = chatKeys.messages(groupId);
    const cached = () => qc.getQueryData<MessagePages>(key);
    try {
      const index = await findOrLoad({
        find: () => flattenPages(cached()).findIndex((m) => m.id === id),
        hasMore: () => {
          const last = cached()?.pages.at(-1);
          return last !== undefined && nextPageParam(last) !== undefined;
        },
        loadMore: async () => {
          const r = await query.fetchNextPage();
          if (r.isError) throw r.error;
        },
      });
      // 끝까지 불러와도 없으면(그 사이 지워짐 등) 이동하지 않는다
      if (index < 0) return;
      setJump((j) => ({ id, seq: (j?.seq ?? 0) + 1 }));
      setHighlight(id);
    } catch {
      setNotice(s.loadFailed);
    }
  };

  const openQuote = (v: QuoteView) => {
    if (v.state !== 'ok') return;
    if (v.kind === 'message') void jumpToMessage(v.messageId);
    else onNavigate(v.route);
  };

  const renderQuote = (m: ChatMessage) => {
    const ref = replyRefOf(m);
    return ref ? <ReplyQuote view={quoteView(ref, lookup)} onOpen={openQuote} /> : null;
  };

  const send = (body: string) => {
    const ok = sender.send(body, reply ?? undefined);
    if (ok) onReplyChange(null);
    return ok;
  };

  const pickPhoto = async () => {
    setNotice(null);
    try {
      const photo = await pickChatPhoto();
      if (photo) sender.sendImage(photo.uri, { tooLarge: photo.tooLarge });
    } catch {
      setNotice(s.photoPickFailed);
    }
  };

  const sendNoteHere = async (body: string, recipientIds: string[] | null): Promise<NoteSendResult> => {
    try {
      return await sendNote(getSupabase(), groupId, body, recipientIds);
    } catch (e) {
      onSendError?.(e);
      throw e;
    }
  };

  return (
    <View style={{ flex: 1 }}>
      {notice ? (
        <AppText color={lightColors.danger} accessibilityRole="alert" style={{ paddingHorizontal: space.screen }}>
          {notice}
        </AppText>
      ) : null}
      <MessageList
        groupId={groupId}
        messages={messages}
        myId={myId}
        nameOf={nameOf}
        loadingOlder={query.isFetchingNextPage}
        onLoadOlder={() => {
          if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
        }}
        onResend={sender.retry}
        onRemove={sender.remove}
        onOpenSystem={(m) => void openSystem(m)}
        active={focused}
        onReply={onReplyChange}
        renderQuote={renderQuote}
        jumpTo={jump}
        highlightId={highlight}
        notes={{ ...noteData, blockedIds, ...(notes ? { onReply: notes.onOpenReply } : {}) }}
      />
      {closedNotice ? (
        <AppText
          color={lightColors.textMuted}
          accessibilityRole="alert"
          style={{ paddingHorizontal: space.screen, paddingVertical: space.lg, textAlign: 'center' }}
        >
          {closedNotice}
        </AppText>
      ) : (
        <Composer
          onSend={send}
          onPickPhoto={() => void pickPhoto()}
          {...(notes ? { onNote: () => setComposingNote(true) } : {})}
          reply={
            reply ? (
              <ReplyQuote view={quoteView(refOfTarget(reply), lookup)} onClear={() => onReplyChange(null)} />
            ) : undefined
          }
        />
      )}
      {notes && composingNote && !closedNotice ? (
        <NoteComposer
          direct={notes.direct}
          members={notes.members}
          nameOf={(id) => nameOf(id)}
          onSend={sendNoteHere}
          onClose={() => setComposingNote(false)}
        />
      ) : null}
    </View>
  );
}
