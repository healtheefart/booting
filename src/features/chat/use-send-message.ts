import { useQueryClient } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import { useMemo } from 'react';

import { getSupabase } from '@/src/lib/supabase';

import type { MessagePages } from './message-pages';
import { sendImageMessage, sendMessage, uploadChatImage } from './queries';
import { chatKeys } from './queryKeys';
import { createChatSender, type ChatSender } from './sender';

// 보내기 연결부(CHAT-R1, R2, R5). 판단은 sender.ts. id는 기기에서 만든다(다시 보내기 중복 방지).
export function useSendMessage(groupId: string, senderId: string): ChatSender {
  const qc = useQueryClient();
  return useMemo(() => {
    const key = chatKeys.messages(groupId);
    return createChatSender({
      groupId,
      senderId,
      update: (fn) => qc.setQueryData<MessagePages>(key, fn),
      get: () => qc.getQueryData<MessagePages>(key),
      send: (m) => sendMessage(getSupabase(), m),
      upload: async (path, localUri) =>
        uploadChatImage(getSupabase(), path, await (await fetch(localUri)).arrayBuffer()),
      sendImage: (m) => sendImageMessage(getSupabase(), m),
      newId: randomUUID,
      now: () => new Date(),
    });
  }, [qc, groupId, senderId]);
}
