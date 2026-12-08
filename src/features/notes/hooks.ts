import { keepPreviousData, useQuery } from '@tanstack/react-query';

import { createSignedUrlMap } from '@/src/lib/storage-urls';
import { getSupabase } from '@/src/lib/supabase';

import { fetchNoteDetails, noteRefsOf, replyVideoPaths, type NoteDetail, type NoteMessageRef } from './queries';
import { noteKeys } from './queryKeys';

// 훅은 연결만 한다. 읽기는 queries.ts, 키는 queryKeys.ts.

/** 답장 영상 버킷(첫 폴더가 방 id라 같은 방 멤버만 읽는다, NOTE-R11) */
const BUCKET = 'records';
/** 서명 URL은 3600초. 만료 전에 새로 받도록 50분이 지나면 오래된 것으로 본다 */
const VIDEO_URL_STALE_MS = 50 * 60 * 1000;

export type NoteDetails = {
  details: Record<string, NoteDetail>;
  /** 답장 영상 경로 → 서명 URL. 로그에 남기지 않는다 */
  videoUrls: Record<string, string>;
};

/**
 * 화면에 보이는 쪽지들의 상세와 답장 영상 URL(CHAT-R16). 화면 포커스가 있을 때만 읽는다(active).
 * 키에 답장 메시지 묶음이 들어 있어 Realtime으로 답장 메시지가 오면 다시 읽는다(폴링하지 않는다, core-beliefs 10).
 * 키가 바뀌는 동안에는 앞의 결과를 보인다(상태가 깜빡이지 않게).
 */
export function useNoteDetails(roomId: string, messages: readonly NoteMessageRef[], active: boolean): NoteDetails {
  const { noteIds, replyIds } = noteRefsOf(messages);
  const details = useQuery({
    queryKey: noteKeys.details(roomId, noteIds, replyIds),
    queryFn: () => fetchNoteDetails(getSupabase(), noteIds),
    enabled: active && noteIds.length > 0,
    placeholderData: keepPreviousData,
  });
  const data = details.data ?? {};
  const paths = replyVideoPaths(data);
  const videos = useQuery({
    queryKey: noteKeys.videos(paths),
    queryFn: () => createSignedUrlMap(getSupabase(), BUCKET, paths),
    enabled: active && paths.length > 0,
    staleTime: VIDEO_URL_STALE_MS,
    gcTime: VIDEO_URL_STALE_MS,
    placeholderData: keepPreviousData,
  });
  return { details: data, videoUrls: videos.data ?? {} };
}
