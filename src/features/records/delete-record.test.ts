import { QueryClient } from '@tanstack/react-query';

import { deleteRecord, deleteRecordOptions } from './delete-record';
import { recordDeletedKeys } from './invalidate';

const RID = 'r1';
const CID = 'c1';

describe('내 기록 삭제', () => {
  it('REC-R12: delete_record RPC를 부르고 오류는 던진다', async () => {
    const rpc = jest.fn(async () => ({ error: null }));
    await deleteRecord({ rpc } as never, RID);
    expect(rpc).toHaveBeenCalledWith('delete_record', { p_record_id: RID });
    const bad = { rpc: jest.fn(async () => ({ error: { message: 'not_allowed' } })) };
    await expect(deleteRecord(bad as never, RID)).rejects.toThrow('not_allowed');
  });

  it('REC-R12: 삭제 뒤 recordDeletedKeys를 모두 무효화한다', async () => {
    const qc = new QueryClient();
    const invalidate = jest.spyOn(qc, 'invalidateQueries').mockResolvedValue(undefined);
    const remove = jest.fn(async (_id: string) => undefined);
    const o = deleteRecordOptions(qc, remove);
    await o.mutationFn({ recordId: RID, challengeId: CID });
    await o.onSuccess(undefined, { recordId: RID, challengeId: CID });
    expect(remove).toHaveBeenCalledWith(RID);
    for (const queryKey of recordDeletedKeys(CID)) expect(invalidate).toHaveBeenCalledWith({ queryKey });
    expect(invalidate).toHaveBeenCalledTimes(recordDeletedKeys(CID).length);
  });
});
