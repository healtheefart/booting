import type { QueryKey } from '@tanstack/react-query';

// 기록 삭제·챌린지 수정 뒤에 다시 읽을 쿼리 키(REC-R12, CHL-R11, R15).
// 기능끼리는 서로의 내부를 import하지 않으므로(ARCHITECTURE) 다른 기능의 키는 접두어 그대로 적는다.
// 아래 키가 각 기능의 queryKeys.ts와 같은지는 scripts/invalidate-keys-sync.test.ts가 확인한다.
// 채팅(활동 소식 메시지) 키는 채팅 기능이 합쳐지면 여기에 더한다(M2 chat은 아직 main에 없다).

const challengeDetail = (challengeId: string): QueryKey => ['challenges', 'detail', challengeId]; // 진행률 포함
const challengeTab: QueryKey = ['challenge-tab'];
const ranking = (challengeId: string): QueryKey => ['ranking', challengeId];
const myRecords: QueryKey = ['my-records'];
const reelOfChallenge = (challengeId: string): QueryKey => ['reel', challengeId]; // 그 챌린지의 모든 하루 영상
const groupChallenges = (groupId: string): QueryKey => ['groups', 'group', groupId, 'challenges'];

/** 내 기록을 지운 뒤: 진행률(상세), 랭킹, 하루 영상, 내 기록, 챌린지 탭 */
export function recordDeletedKeys(challengeId: string): QueryKey[] {
  return [challengeDetail(challengeId), ranking(challengeId), reelOfChallenge(challengeId), myRecords, challengeTab];
}

/** 챌린지를 고치거나 지운 뒤: 상세·챌린지 탭·랭킹·내 기록(제목 표시), 그룹 id를 알면 그룹 홈 챌린지 목록 */
export function challengeChangedKeys(challengeId: string, groupId?: string): QueryKey[] {
  const keys = [challengeDetail(challengeId), challengeTab, ranking(challengeId), myRecords];
  return groupId === undefined ? keys : [...keys, groupChallenges(groupId)];
}
