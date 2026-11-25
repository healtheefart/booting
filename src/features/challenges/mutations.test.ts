import { QueryClient } from '@tanstack/react-query';

import {
  createChallengeOptions,
  invalidateAfterUpload,
  joinOptions,
  leaveOptions,
  customTitleOptions,
} from './mutations';
import { challengeKeys, challengeTabKey } from './queryKeys';
import type { ChallengePayload } from './form-builder/draft';

const CID = '22222222-2222-4222-8222-222222222222';
const GID = '11111111-1111-4111-8111-111111111111';

function setup() {
  const qc = new QueryClient();
  const invalidate = jest.spyOn(qc, 'invalidateQueries').mockResolvedValue(undefined);
  return { qc, invalidate };
}

describe('challenge mutations', () => {
  it('CHL-R1: 만들기는 챌린지 탭을 무효화한다', async () => {
    const { qc, invalidate } = setup();
    const create = jest.fn(async (_p: ChallengePayload) => CID);
    const o = createChallengeOptions(qc, create);
    const payload = { group_id: GID } as ChallengePayload;
    await expect(o.mutationFn(payload)).resolves.toBe(CID);
    await o.onSuccess();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: challengeTabKey });
  });

  it('CHL-R6: 참여하기는 상세와 챌린지 탭을 무효화한다', async () => {
    const { qc, invalidate } = setup();
    const join = jest.fn(async (_id: string) => undefined);
    const o = joinOptions(qc, join);
    await o.mutationFn(CID);
    await o.onSuccess(undefined, CID);
    expect(join).toHaveBeenCalledWith(CID);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: challengeKeys.detail(CID) });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: challengeTabKey });
  });

  it('CHL-R16: 참여 취소도 상세와 챌린지 탭을 무효화한다', async () => {
    const { qc, invalidate } = setup();
    const o = leaveOptions(
      qc,
      jest.fn(async (_id: string) => undefined),
    );
    await o.onSuccess(undefined, CID);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: challengeKeys.detail(CID) });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: challengeTabKey });
  });

  it('CHL-R13: 내 제목 저장은 상세와 챌린지 탭을 무효화한다', async () => {
    const { qc, invalidate } = setup();
    const save = jest.fn(async (_id: string, _t: string | null) => undefined);
    const o = customTitleOptions(qc, save);
    await o.mutationFn({ challengeId: CID, title: '내 운동' });
    await o.onSuccess(undefined, { challengeId: CID, title: '내 운동' });
    expect(save).toHaveBeenCalledWith(CID, '내 운동');
    expect(invalidate).toHaveBeenCalledWith({ queryKey: challengeKeys.detail(CID) });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: challengeTabKey });
  });

  it('REC-R6: 기록 업로드가 끝나면 그 챌린지 상세와 챌린지 탭을 한 번씩 무효화한다', async () => {
    const { qc, invalidate } = setup();
    await invalidateAfterUpload(qc, [CID, CID, 'other']);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: challengeKeys.detail(CID) });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: challengeKeys.detail('other') });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: challengeTabKey });
    expect(invalidate).toHaveBeenCalledTimes(3);
  });

  it('REC-R6: 끝난 챌린지가 없으면 아무것도 하지 않는다', async () => {
    const { qc, invalidate } = setup();
    await invalidateAfterUpload(qc, []);
    expect(invalidate).not.toHaveBeenCalled();
  });
});
