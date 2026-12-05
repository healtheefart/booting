import { QueryClient } from '@tanstack/react-query';

import { splitMessageSocial, type MessageSocial } from './message-batch';
import { loadMissingMessageSocial, refreshMessageSocial } from './message-social-load';
import { fetchMessageSocial } from './queries';
import { socialKeys } from './queryKeys';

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

jest.mock('@/src/lib/supabase', () => ({ getSupabase: () => ({ tag: 'client' }) }));
jest.mock('./queries', () => ({ fetchMessageSocial: jest.fn() }));

const key = socialKeys.messageBatch('g1');
const fetchMock = fetchMessageSocial as jest.Mock;

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (_c: unknown, ids: string[]) => splitMessageSocial(ids, [], 'me'));
});

describe('loadMissingMessageSocial', () => {
  it('SOC-R1: 새로 생긴 메시지 id만 읽어 이미 읽은 값에 합친다(이미 읽은 id는 다시 읽지 않는다)', async () => {
    const qc = newClient();
    qc.setQueryData(key, splitMessageSocial(['m1'], [], 'me'));
    await loadMissingMessageSocial(qc, key, ['m1', 'm2'], 'me', new Set());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith({ tag: 'client' }, ['m2'], 'me');
    expect(Object.keys(qc.getQueryData<MessageSocial>(key)!.reactions).sort()).toEqual(['m1', 'm2']);
  });

  it('SOC-R1: 처음 읽기가 끝나기 전(값 없음)에는 아무것도 읽지 않는다', async () => {
    const qc = newClient();
    await loadMissingMessageSocial(qc, key, ['m1'], 'me', new Set());
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('SOC-R1: 모두 읽은 상태면 읽지 않는다', async () => {
    const qc = newClient();
    qc.setQueryData(key, splitMessageSocial(['m1'], [], 'me'));
    await loadMissingMessageSocial(qc, key, ['m1'], 'me', new Set());
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('SOC-R1: 이미 읽는 중인 id는 겹쳐 읽지 않고, 끝나면 다시 읽을 수 있다', async () => {
    const qc = newClient();
    qc.setQueryData(key, splitMessageSocial(['m1'], [], 'me'));
    const inflight = new Set<string>();
    await Promise.all([
      loadMissingMessageSocial(qc, key, ['m1', 'm2'], 'me', inflight),
      loadMissingMessageSocial(qc, key, ['m1', 'm2'], 'me', inflight),
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(inflight.size).toBe(0);
  });

  it('SOC-R1: 읽기에 실패하면 다음 기회에 다시 읽을 수 있게 진행 표시를 지우고 던지지 않는다', async () => {
    const qc = newClient();
    qc.setQueryData(key, splitMessageSocial(['m1'], [], 'me'));
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    const inflight = new Set<string>();
    await expect(loadMissingMessageSocial(qc, key, ['m1', 'm2'], 'me', inflight)).resolves.toBeUndefined();
    expect(inflight.size).toBe(0);
    expect(qc.getQueryData<MessageSocial>(key)!.reactions.m2).toBeUndefined();
  });
});

describe('refreshMessageSocial', () => {
  it('SOC-R1: 그 메시지 하나만 다시 읽어 바꿔 넣는다', async () => {
    const qc = newClient();
    qc.setQueryData(key, splitMessageSocial(['m1', 'm2'], [{ message_id: 'm2', kind: 'heart', user_id: 'x' }], 'me'));
    fetchMock.mockImplementation(async (_c: unknown, ids: string[]) =>
      splitMessageSocial(ids, [{ message_id: 'm1', kind: 'fire', user_id: 'x' }], 'me'),
    );
    await refreshMessageSocial(qc, key, 'm1', 'me');
    const d = qc.getQueryData<MessageSocial>(key)!;
    expect(fetchMock).toHaveBeenCalledWith({ tag: 'client' }, ['m1'], 'me');
    expect(d.reactions.m1?.find((r) => r.kind === 'fire')?.count).toBe(1);
    expect(d.reactions.m2?.find((r) => r.kind === 'heart')?.count).toBe(1);
  });

  it('SOC-R1: 못 읽으면 묶음 전체를 무효화한다', async () => {
    const qc = newClient();
    const spy = jest.spyOn(qc, 'invalidateQueries');
    fetchMock.mockRejectedValue(new Error('offline'));
    await refreshMessageSocial(qc, key, 'm1', 'me');
    expect(spy).toHaveBeenCalledWith({ queryKey: key });
  });
});
