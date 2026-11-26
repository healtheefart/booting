import { QueryClient } from '@tanstack/react-query';
import {
  acknowledgeOptions,
  invalidateAfterPushAcknowledge,
  cancelCareOptions,
  resumeCareOptions,
  sendCareOptions,
  stopCareOptions,
} from './mutations';
import { careKeys } from './queryKeys';

const GID = 'g1';
const RID = 'r1';
const SID = 's1';

function setup() {
  const qc = new QueryClient();
  const invalidate = jest.spyOn(qc, 'invalidateQueries').mockResolvedValue(undefined);
  return { qc, invalidate };
}

const invalidated = (invalidate: jest.SpyInstance) =>
  invalidate.mock.calls.map((c) => (c[0] as { queryKey: unknown }).queryKey);

describe('mutations', () => {
  it('CARE-R1: 보내기는 결과를 돌려주고 그 그룹 목록을 무효화한다', async () => {
    const { qc, invalidate } = setup();
    const send = jest.fn(async () => ({ reminderId: RID, mayNotReceive: false }));
    const o = sendCareOptions(qc, GID, send);
    const input = { receiverId: 'u', message: '약 드세요', emoji: null, repeatIntervalMin: 10, maxRepeats: 3 };
    await expect(o.mutationFn(input)).resolves.toEqual({ reminderId: RID, mayNotReceive: false });
    expect(send).toHaveBeenCalledWith(input);
    await o.onSuccess();
    expect(invalidated(invalidate)).toEqual([careKeys.list(GID)]);
  });

  it('CARE-R4: 확인은 목록과 상세를 무효화한다', async () => {
    const { qc, invalidate } = setup();
    const ack = jest.fn(async (_r: string) => undefined);
    const o = acknowledgeOptions(qc, ack);
    await o.mutationFn({ groupId: GID, reminderId: RID });
    expect(ack).toHaveBeenCalledWith(RID);
    await o.onSuccess(undefined, { groupId: GID, reminderId: RID });
    expect(invalidated(invalidate)).toEqual([careKeys.list(GID), careKeys.detail(RID)]);
  });

  it('CARE-R18: 취소는 목록과 상세를 무효화한다', async () => {
    const { qc, invalidate } = setup();
    const cancel = jest.fn(async (_r: string) => undefined);
    const o = cancelCareOptions(qc, cancel);
    await o.mutationFn({ groupId: GID, reminderId: RID });
    expect(cancel).toHaveBeenCalledWith(RID);
    await o.onSuccess(undefined, { groupId: GID, reminderId: RID });
    expect(invalidated(invalidate)).toEqual([careKeys.list(GID), careKeys.detail(RID)]);
  });

  it('CARE-R9: 그만 받기는 목록·상세·그만 받는 중 키를 무효화한다', async () => {
    const { qc, invalidate } = setup();
    const stop = jest.fn(async (_g: string, _s: string) => undefined);
    const o = stopCareOptions(qc, stop);
    const v = { groupId: GID, reminderId: RID, senderId: SID };
    await o.mutationFn(v);
    expect(stop).toHaveBeenCalledWith(GID, SID);
    await o.onSuccess(undefined, v);
    expect(invalidated(invalidate)).toEqual([careKeys.list(GID), careKeys.detail(RID), careKeys.stopped(GID, SID)]);
  });

  it('CARE-R17: 다시 받기는 목록·상세·그만 받는 중 키를 무효화한다', async () => {
    const { qc, invalidate } = setup();
    const resume = jest.fn(async (_g: string, _s: string) => undefined);
    const o = resumeCareOptions(qc, resume);
    const v = { groupId: GID, reminderId: RID, senderId: SID };
    await o.mutationFn(v);
    expect(resume).toHaveBeenCalledWith(GID, SID);
    await o.onSuccess(undefined, v);
    expect(invalidated(invalidate)).toEqual([careKeys.list(GID), careKeys.detail(RID), careKeys.stopped(GID, SID)]);
  });
});

describe('invalidateAfterPushAcknowledge', () => {
  it('CARE-R4: 푸시로 확인한 뒤에는 챙겨주기 쿼리를 모두 다시 읽는다', async () => {
    const invalidateQueries = jest.fn(async () => undefined);
    await invalidateAfterPushAcknowledge({ invalidateQueries } as unknown as QueryClient);
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['care'] });
  });
});
