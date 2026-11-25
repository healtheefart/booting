import type { UploadJob } from '@/src/lib/upload-queue';

import { finishedChallenges } from './uploaded-jobs';

const job = (id: string, challengeId: string, state: UploadJob['state']): UploadJob =>
  ({ id, challengeId, state }) as UploadJob;

describe('finishedChallenges', () => {
  it('REC-R6: 목록에서 사라진 작업의 챌린지를 알려 준다(올라가서 대기열에서 빠진 것)', () => {
    const prev = [job('a', 'c1', 'uploading'), job('b', 'c2', 'pending')];
    expect(finishedChallenges(prev, [job('b', 'c2', 'pending')])).toEqual(['c1']);
  });

  it('REC-R6: 같은 챌린지는 한 번만, 여러 챌린지는 모두', () => {
    const prev = [job('a', 'c1', 'uploading'), job('b', 'c1', 'pending'), job('c', 'c2', 'pending')];
    expect(finishedChallenges(prev, [])).toEqual(['c1', 'c2']);
  });

  it('REC-R14: 서버가 거부한 작업이 지워진 것은 올라간 것이 아니다', () => {
    expect(finishedChallenges([job('a', 'c1', 'rejected')], [])).toEqual([]);
  });

  it('상태만 바뀌었거나 새로 생긴 작업은 끝난 것이 아니다', () => {
    const prev = [job('a', 'c1', 'pending')];
    expect(finishedChallenges(prev, [job('a', 'c1', 'uploading'), job('n', 'c3', 'pending')])).toEqual([]);
    expect(finishedChallenges([], [job('n', 'c3', 'pending')])).toEqual([]);
  });
});
