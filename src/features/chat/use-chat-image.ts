import { useQuery } from '@tanstack/react-query';

import { getSupabase } from '@/src/lib/supabase';

import { fetchChatImageUrl } from './queries';
import { chatKeys } from './queryKeys';

/** 서명 URL은 3600초. 만료 전에 새로 받도록 50분이 지나면 오래된 것으로 본다 */
const IMAGE_URL_STALE_MS = 50 * 60 * 1000;

/** 채팅 사진의 서명 URL(CHAT-R5). enabled가 false면(기기 사진을 보여 주는 중) 받지 않는다 */
export const useChatImageUrl = (path: string, enabled: boolean) =>
  useQuery({
    queryKey: chatKeys.imageUrl(path),
    queryFn: () => fetchChatImageUrl(getSupabase(), path),
    enabled,
    staleTime: IMAGE_URL_STALE_MS,
    gcTime: IMAGE_URL_STALE_MS,
  });
