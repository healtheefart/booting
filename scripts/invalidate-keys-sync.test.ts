import { challengeKeys, challengeTabKey } from '@/src/features/challenges/queryKeys';
import { chatKeys } from '@/src/features/chat/queryKeys';
import { groupDeletedKeys, ownerChangedKeys } from '@/src/features/groups/mutations';
import { groupKeys } from '@/src/features/groups/queryKeys';
import { myRecordsKeys } from '@/src/features/my-records/queryKeys';
import { rankingKey } from '@/src/features/ranking/queryKeys';
import { challengeChangedKeys, recordDeletedKeys } from '@/src/features/records/invalidate';
import { reelKeys } from '@/src/features/reel/queryKeys';

// records/invalidate.ts는 다른 기능의 키를 접두어 그대로 적는다. 원본 queryKeys가 바뀌면 여기서 걸린다.
// (기능 안 테스트에서는 다른 기능을 import할 수 없어서 scripts 쪽에 둔다.)
const CID = 'cid';
const GID = 'gid';

describe('REC-R12, CHL-R11: records/invalidate 키가 각 기능의 queryKeys와 같다', () => {
  it('recordDeletedKeys', () => {
    expect(recordDeletedKeys(CID)).toEqual([
      challengeKeys.detail(CID),
      rankingKey(CID),
      reelKeys.day(CID, 'u', 'd').slice(0, 2),
      myRecordsKeys.all,
      challengeTabKey,
      chatKeys.messages('g').slice(0, 2),
    ]);
  });

  it('challengeChangedKeys', () => {
    expect(challengeChangedKeys(CID, GID)).toEqual([
      challengeKeys.detail(CID),
      challengeTabKey,
      rankingKey(CID),
      myRecordsKeys.all,
      groupKeys.challenges(GID),
    ]);
  });
});

describe('GRP-R14, R15: groups/mutations의 다른 기능 접두어가 각 기능의 queryKeys와 같다', () => {
  it('groupDeletedKeys', () => {
    expect(groupDeletedKeys).toEqual([myRecordsKeys.all, rankingKey(CID).slice(0, 1), challengeKeys.all]);
  });

  it('ownerChangedKeys', () => {
    expect(ownerChangedKeys).toEqual([challengeKeys.canManage(CID).slice(0, 2)]);
  });
});
