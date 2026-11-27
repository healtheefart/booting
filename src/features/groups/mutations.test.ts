import { QueryClient } from '@tanstack/react-query';
import { RpcError } from './errors';
import {
  acceptInviteOptions,
  createGroupOptions,
  createInviteOptions,
  deleteGroupOptions,
  kickMemberOptions,
  leaveGroupOptions,
  renameGroupOptions,
  groupDeletedKeys,
  ownerChangedKeys,
  transferOwnerOptions,
  unbanMemberOptions,
} from './mutations';
import { groupKeys } from './queryKeys';

const GID = '11111111-1111-4111-8111-111111111111';

function setup() {
  const qc = new QueryClient();
  const invalidate = jest.spyOn(qc, 'invalidateQueries').mockResolvedValue(undefined);
  const remove = jest.spyOn(qc, 'removeQueries');
  return { qc, invalidate, remove };
}

describe('mutations', () => {
  it('GRP-R1: 그룹 만들기는 목록 키를 무효화한다', async () => {
    const { qc, invalidate } = setup();
    const create = jest.fn(async (_n: string) => GID);
    const o = createGroupOptions(qc, create);
    await expect(o.mutationFn('우리 가족')).resolves.toBe(GID);
    await o.onSuccess();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: groupKeys.list });
  });

  it('GRP-R4: 초대 만들기는 코드를 돌려준다', async () => {
    const make = jest.fn(async (_g: string) => 'abcDEF123456');
    const o = createInviteOptions(make);
    await expect(o.mutationFn(GID)).resolves.toBe('abcDEF123456');
    expect(make).toHaveBeenCalledWith(GID);
  });

  it('GRP-R6: 초대 수락은 그룹 목록을 무효화한다', async () => {
    const { qc, invalidate } = setup();
    const accept = jest.fn(async (_c: string) => GID);
    const o = acceptInviteOptions(qc, accept);
    await expect(o.mutationFn('abc')).resolves.toBe(GID);
    await o.onSuccess();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: groupKeys.list });
  });

  it('GRP-R10: 나가기는 그 그룹 캐시를 지우고 목록을 무효화한다', async () => {
    const { qc, invalidate, remove } = setup();
    const leave = jest.fn(async (_g: string) => undefined);
    const o = leaveGroupOptions(qc, leave);
    await o.mutationFn(GID);
    await o.onSuccess(undefined, GID);
    expect(remove).toHaveBeenCalledWith({ queryKey: groupKeys.group(GID) });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: groupKeys.list });
  });

  it('GRP-R14: 그룹 삭제는 내 기록·랭킹·챌린지 접두어도 무효화한다', async () => {
    const { qc, invalidate } = setup();
    await deleteGroupOptions(
      qc,
      jest.fn(async (_g: string) => undefined),
    ).onSuccess(undefined, GID);
    expect(groupDeletedKeys).toEqual([['my-records'], ['ranking'], ['challenges']]);
    for (const queryKey of groupDeletedKeys) expect(invalidate).toHaveBeenCalledWith({ queryKey });
  });

  it('RpcError는 코드를 가진다', () => {
    const e = new RpcError('group_full');
    expect(e.code).toBe('group_full');
    expect(e).toBeInstanceOf(Error);
  });
});

describe('그룹 관리 mutations', () => {
  const U = '22222222-2222-4222-8222-222222222222';
  const ok = jest.fn(async () => undefined);

  it('GRP-R12: 이름 변경은 그룹 상세와 목록을 무효화한다', async () => {
    const { qc, invalidate } = setup();
    const o = renameGroupOptions(qc, ok);
    await o.onSuccess(undefined, { groupId: GID });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: groupKeys.detail(GID) });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: groupKeys.list });
  });

  it('GRP-R13, R20: 내보내기는 멤버 목록과 내보낸 멤버 목록을 무효화한다', async () => {
    const { qc, invalidate } = setup();
    await kickMemberOptions(qc, ok).onSuccess(undefined, { groupId: GID, userId: U });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: groupKeys.members(GID) });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: groupKeys.bans(GID) });
  });

  it('GRP-R15: 방장 넘기기는 멤버 목록을 무효화한다', async () => {
    const { qc, invalidate } = setup();
    await transferOwnerOptions(qc, ok).onSuccess(undefined, { groupId: GID, userId: U });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: groupKeys.members(GID) });
  });

  it("GRP-R15: 방장 넘기기는 챌린지 관리 권한 접두어 ['challenges', 'can-manage']도 무효화한다", async () => {
    const { qc, invalidate } = setup();
    await transferOwnerOptions(qc, ok).onSuccess(undefined, { groupId: GID, userId: U });
    expect(ownerChangedKeys).toEqual([['challenges', 'can-manage']]);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['challenges', 'can-manage'] });
  });

  it('GRP-R14: 그룹 삭제는 캐시를 지우고 목록을 무효화한다', async () => {
    const { qc, invalidate, remove } = setup();
    await deleteGroupOptions(
      qc,
      jest.fn(async (_g: string) => undefined),
    ).onSuccess(undefined, GID);
    expect(remove).toHaveBeenCalledWith({ queryKey: groupKeys.group(GID) });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: groupKeys.list });
  });

  it('GRP-R20: 해제는 내보낸 멤버 목록을 무효화한다', async () => {
    const { qc, invalidate } = setup();
    await unbanMemberOptions(qc, ok).onSuccess(undefined, { groupId: GID, userId: U });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: groupKeys.bans(GID) });
  });
});
