import type { Href } from 'expo-router';

import { getSupabase } from '@/src/lib/supabase';

import { fetchChallengeGroupId } from './queries';
import { openReplyToRecord } from './reply';

/**
 * 하루 영상 화면의 [답장](CHAT-R19): 챌린지가 속한 그룹을 읽어 그 그룹 채팅을 열고 기록을 붙인다.
 * 그룹을 볼 수 없으면 열지 않고 false. 조회 오류는 던진다(화면이 strings 문장으로 알린다).
 */
export async function openReplyToChallengeRecord(
  router: { push: (href: Href) => void },
  challengeId: string,
  recordId: string,
): Promise<boolean> {
  const groupId = await fetchChallengeGroupId(getSupabase(), challengeId);
  if (!groupId) return false;
  openReplyToRecord(router, groupId, recordId);
  return true;
}
