import { QueryClient } from '@tanstack/react-query';
import { largeTextMutationOptions } from './large-text-mutation';
import type { Profile } from './profile';
import { authKeys } from './queryKeys';

// 테스트가 만든 QueryClient는 끝에 비운다. gc 타이머가 남으면 jest 워커가 끝나지 않는다(#111).
const clients: QueryClient[] = [];
const newClient = () => {
  const c = new QueryClient();
  clients.push(c);
  return c;
};
afterEach(() => {
  for (const c of clients.splice(0)) c.clear();
});

const profile: Profile = { id: 'u1', nickname: '부팅이', avatar_url: null, large_text: false, age_confirmed_at: 'x' };

function setup(seed: Profile | 'none' = profile) {
  const queryClient = newClient();
  if (seed !== 'none') queryClient.setQueryData(authKeys.profile('u1'), seed);
  const save = jest.fn(async (_v: boolean) => undefined);
  const options = largeTextMutationOptions(queryClient, 'u1', save);
  const read = () => queryClient.getQueryData<Profile | null>(authKeys.profile('u1'));
  return { queryClient, save, options, read };
}

describe('largeTextMutationOptions', () => {
  it('AUTH-R6: 저장 전에 캐시의 large_text를 바로 바꾼다', async () => {
    const t = setup();
    const context = await t.options.onMutate(true);
    expect(t.read()?.large_text).toBe(true);
    expect(context.previous).toEqual(profile);
  });

  it('AUTH-R6: 저장이 실패하면 이전 값으로 되돌린다', async () => {
    const t = setup();
    const context = await t.options.onMutate(true);
    t.options.onError(new Error('x'), true, context);
    expect(t.read()?.large_text).toBe(false);
  });

  it('AUTH-R6: 캐시가 없으면 아무것도 쓰지 않고, 되돌릴 값이 없으면 그대로 둔다', async () => {
    const t = setup('none');
    const context = await t.options.onMutate(true);
    expect(t.read()).toBeUndefined();
    t.options.onError(new Error('x'), true, context);
    t.options.onError(new Error('x'), true, undefined);
    expect(t.read()).toBeUndefined();
  });

  it('AUTH-R6: 끝나면 프로필을 다시 읽도록 무효화하고, 저장 함수는 그대로 쓴다', async () => {
    const t = setup();
    const spy = jest.spyOn(t.queryClient, 'invalidateQueries');
    await t.options.onSettled();
    expect(spy).toHaveBeenCalledWith({ queryKey: authKeys.profile('u1') });
    await t.options.mutationFn(true);
    expect(t.save).toHaveBeenCalledWith(true);
  });
});
