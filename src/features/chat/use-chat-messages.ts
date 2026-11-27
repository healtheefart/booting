import { useInfiniteQuery } from '@tanstack/react-query';

import { getSupabase } from '@/src/lib/supabase';

import { nextPageParam, type MessageCursor } from './message-pages';
import { fetchMessagesPage } from './queries';
import { chatKeys } from './queryKeys';

// 채팅 메시지(CHAT-R4). 최근 30개부터, 위로 올리면 커서로 이전 페이지.
// 새 메시지는 Realtime·재동기화로 캐시에 합치므로 자동 다시 읽기를 끈다(다시 읽으면 보내는 중·실패 메시지가 사라진다).
export const useChatMessages = (groupId: string) =>
  useInfiniteQuery({
    queryKey: chatKeys.messages(groupId),
    queryFn: ({ pageParam }: { pageParam: MessageCursor | null }) =>
      fetchMessagesPage(getSupabase(), groupId, pageParam),
    initialPageParam: null as MessageCursor | null,
    getNextPageParam: nextPageParam,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
