import type { QueryKey } from '@tanstack/react-query';

// 기록 삭제·챌린지 수정 뒤에 다시 읽을 쿼리 키(REC-R12, CHL-R11, R15).
// 기능끼리는 서로의 내부를 import하지 않으므로(ARCHITECTURE) 다른 기능의 키는 접두어 그대로 적는다.
// 아래 키가 각 기능의 queryKeys.ts와 같은지는 scripts/invalidate-keys-sync.test.ts가 확인한다.

const challengeDetail = (challengeId: string): QueryKey => ['challenges', 'detail', challengeId]; // 진행률 포함
const challengeTab: QueryKey = ['challenge-tab'];
const ranking = (challengeId: string): QueryKey => ['ranking', challengeId];
const myRecords: QueryKey = ['my-records'];
const reelOfChallenge = (challengeId: string): QueryKey => ['reel', challengeId]; // 그 챌린지의 모든 하루 영상
// 모든 그룹의 채팅 메시지. delete_record가 그 기록의 활동 소식 메시지를 지우는데 그룹 id를 모르므로 접두어로 다시 읽는다.
const chatMessages: QueryKey = ['chat', 'messages'];
const groupChallenges = (groupId: string): QueryKey => ['groups', 'group', groupId, 'challenges'];

/** 내 기록을 지운 뒤: 진행률(상세), 랭킹, 하루 영상, 내 기록, 챌린지 탭, 채팅 메시지(활동 소식, REC-R12) */
export function recordDeletedKeys(challengeId: string): QueryKey[] {
  return [
    challengeDetail(challengeId),
    ranking(challengeId),
    reelOfChallenge(challengeId),
    myRecords,
    challengeTab,
    chatMessages,
  ];
}

/** 챌린지를 고치거나 지운 뒤: 상세·챌린지 탭·랭킹·내 기록(제목 표시), 그룹 id를 알면 그룹 홈 챌린지 목록 */
export function challengeChangedKeys(challengeId: string, groupId?: string): QueryKey[] {
  const keys = [challengeDetail(challengeId), challengeTab, ranking(challengeId), myRecords];
  return groupId === undefined ? keys : [...keys, groupChallenges(groupId)];
}
