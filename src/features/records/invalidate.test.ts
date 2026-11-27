import { challengeChangedKeys, recordDeletedKeys } from './invalidate';

const CID = '22222222-2222-4222-8222-222222222222';
const GID = '11111111-1111-4111-8111-111111111111';

describe('무효화 키', () => {
  it("RANK-R6/REC-R12: recordDeletedKeys에 ['ranking', cid]와 진행률 키 포함", () => {
    const keys = recordDeletedKeys(CID);
    expect(keys).toContainEqual(['ranking', CID]);
    expect(keys).toContainEqual(['challenges', 'detail', CID]); // 진행률은 챌린지 상세 쿼리가 읽는다
  });

  it('REC-R12: 하루 영상·내 기록·챌린지 탭 키 포함', () => {
    const keys = recordDeletedKeys(CID);
    expect(keys).toContainEqual(['reel', CID]);
    expect(keys).toContainEqual(['my-records']);
    expect(keys).toContainEqual(['challenge-tab']);
  });

  it("REC-R12: recordDeletedKeys에 채팅 메시지 접두어 ['chat', 'messages'] 포함(활동 소식 메시지가 지워짐)", () => {
    expect(recordDeletedKeys(CID)).toContainEqual(['chat', 'messages']);
  });

  it('CHL-R11, R15: challengeChangedKeys는 상세·챌린지 탭·랭킹·내 기록, 그룹 id가 있으면 그룹 챌린지 목록', () => {
    expect(challengeChangedKeys(CID)).toEqual([
      ['challenges', 'detail', CID],
      ['challenge-tab'],
      ['ranking', CID],
      ['my-records'],
    ]);
    expect(challengeChangedKeys(CID, GID)).toContainEqual(['groups', 'group', GID, 'challenges']);
  });
});
