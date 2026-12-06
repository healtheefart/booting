import { MutationObserver, QueryClient } from '@tanstack/react-query';
import { fetchNotifySettings, notifySettingsMutationOptions, saveNotifySettings, type NotifyValues } from './hooks';
import { notifyKeys } from './queryKeys';

jest.mock('@/src/lib/supabase', () => ({ getSupabase: () => ({}) }));
jest.mock('@/src/features/auth', () => ({ useSession: () => ({ session: null }) }));

// 테스트가 만든 QueryClient는 끝에 비운다(#111).
const clients: QueryClient[] = [];
const newClient = () => {
  const c = new QueryClient();
  clients.push(c);
  return c;
};
afterEach(() => {
  for (const c of clients.splice(0)) c.clear();
});

const allOn: NotifyValues = { chat: true, challenge: true, note: true };

describe('saveNotifySettings', () => {
  it('SOC-R15: 바뀐 칸만 보내고 나머지 칸은 null로 보낸다', async () => {
    const rpc = jest.fn(async (_n: string, _a: unknown) => ({ error: null as unknown }));
    await saveNotifySettings({ rpc } as never, { chat: false });
    expect(rpc).toHaveBeenCalledWith('set_notify_settings', { p_chat: false, p_challenge: null, p_note: null });
    await saveNotifySettings({ rpc } as never, { challenge: true, note: false });
    expect(rpc).toHaveBeenLastCalledWith('set_notify_settings', { p_chat: null, p_challenge: true, p_note: false });
  });

  it('SOC-R15: 서버 오류는 던진다', async () => {
    const rpc = jest.fn(async () => ({ error: { message: 'boom' } }));
    await expect(saveNotifySettings({ rpc } as never, { note: false })).rejects.toEqual({ message: 'boom' });
  });
});

describe('fetchNotifySettings', () => {
  const client = (data: unknown, error: unknown = null) => {
    const eq = jest.fn(() => ({ maybeSingle: async () => ({ data, error }) }));
    const select = jest.fn(() => ({ eq }));
    return { client: { from: jest.fn(() => ({ select })) }, select, eq };
  };

  it('SOC-R15: 본인 행의 notify_* 를 읽어 좁힌다', async () => {
    const c = client({ notify_chat: false, notify_challenge: true, notify_note: true });
    expect(await fetchNotifySettings(c.client as never, 'u1')).toEqual({ chat: false, challenge: true, note: true });
    expect(c.client.from).toHaveBeenCalledWith('profiles');
    expect(c.select).toHaveBeenCalledWith('notify_chat, notify_challenge, notify_note');
    expect(c.eq).toHaveBeenCalledWith('id', 'u1');
  });

  it('SOC-R15: 행이 없으면 기본값(모두 켜짐), 모양이 틀리면 던진다', async () => {
    expect(await fetchNotifySettings(client(null).client as never, 'u1')).toEqual(allOn);
    await expect(fetchNotifySettings(client({ notify_chat: 'yes' }).client as never, 'u1')).rejects.toThrow();
    await expect(fetchNotifySettings(client(null, new Error('net')).client as never, 'u1')).rejects.toThrow('net');
  });
});

describe('notifySettingsMutationOptions', () => {
  function setup(seed: NotifyValues | 'none' = allOn) {
    const queryClient = newClient();
    if (seed !== 'none') queryClient.setQueryData(notifyKeys.settings('u1'), seed);
    const save = jest.fn(async (_p: Partial<NotifyValues>) => undefined);
    const options = notifySettingsMutationOptions(queryClient, 'u1', save);
    const read = () => queryClient.getQueryData<NotifyValues>(notifyKeys.settings('u1'));
    return { save, options, read };
  }

  it('SOC-R15: 저장 전에 바뀐 칸만 바로 반영한다', async () => {
    const t = setup();
    await t.options.onMutate({ chat: false });
    expect(t.read()).toEqual({ chat: false, challenge: true, note: true });
  });

  it('SOC-R15: 저장이 실패하면 원래 값으로 되돌린다', async () => {
    const t = setup();
    const context = await t.options.onMutate({ note: false });
    t.options.onError(new Error('x'), { note: false }, context);
    expect(t.read()).toEqual(allOn);
  });

  /** 실제 QueryClient로 mutation 두 개를 연달아 돌린다. 저장은 테스트가 직접 끝낸다. */
  function racing() {
    const queryClient = newClient();
    const key = notifyKeys.settings('u1');
    queryClient.setQueryData(key, allOn);
    const pending: { resolve: () => void; reject: (e: unknown) => void }[] = [];
    const save = jest.fn(
      (_p: Partial<NotifyValues>) =>
        new Promise<void>((resolve, reject) => {
          pending.push({ resolve, reject });
        }),
    );
    const invalidate = jest.spyOn(queryClient, 'invalidateQueries');
    const mutate = (patch: Partial<NotifyValues>) =>
      new MutationObserver(queryClient, notifySettingsMutationOptions(queryClient, 'u1', save))
        .mutate(patch)
        .catch(() => undefined);
    const read = () => queryClient.getQueryData<NotifyValues>(key);
    const flush = () => new Promise((r) => setTimeout(r, 0));
    return { pending, invalidate, mutate, read, flush, save };
  }

  it('SOC-R15: 연달아 바꾼 뒤 첫 저장이 실패하면 그 칸만 되돌리고 둘째 칸은 남긴다', async () => {
    const t = racing();
    const first = t.mutate({ chat: false });
    await t.flush();
    const second = t.mutate({ note: false });
    await t.flush();
    expect(t.read()).toEqual({ chat: false, challenge: true, note: false });

    t.pending[0]!.reject(new Error('offline'));
    await first;
    expect(t.read()).toEqual({ chat: true, challenge: true, note: false });

    t.pending[1]!.resolve();
    await second;
  });

  it('SOC-R15: 다른 저장이 진행 중이면 다시 읽지 않고, 마지막 저장이 끝나야 다시 읽는다', async () => {
    const t = racing();
    const first = t.mutate({ chat: false });
    await t.flush();
    const second = t.mutate({ note: false });
    await t.flush();

    t.pending[0]!.resolve();
    await first;
    expect(t.invalidate).not.toHaveBeenCalled();
    expect(t.read()).toEqual({ chat: false, challenge: true, note: false });

    t.pending[1]!.resolve();
    await second;
    expect(t.invalidate).toHaveBeenCalledTimes(1);
  });

  it('SOC-R15: 캐시가 없으면 아무것도 쓰지 않는다', async () => {
    const t = setup('none');
    const context = await t.options.onMutate({ chat: false });
    t.options.onError(new Error('x'), { chat: false }, context);
    expect(t.read()).toBeUndefined();
  });
});
