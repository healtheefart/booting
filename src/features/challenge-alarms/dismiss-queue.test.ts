import { createDismissQueue, DISMISS_QUEUE_MAX, DISMISS_QUEUE_STORAGE_KEY } from './dismiss-queue';

const R1 = '7a9d1e22-8b4c-4f60-a1d3-5e6f7a8b9c01';
const R2 = '7a9d1e22-8b4c-4f60-a1d3-5e6f7a8b9c02';

function memoryStore() {
  const map = new Map<string, string>();
  return {
    map,
    getItemAsync: jest.fn(async (k: string) => map.get(k) ?? null),
    setItemAsync: jest.fn(async (k: string, v: string) => {
      map.set(k, v);
    }),
    deleteItemAsync: jest.fn(async (k: string) => {
      map.delete(k);
    }),
  };
}

const stored = (store: ReturnType<typeof memoryStore>) =>
  JSON.parse(store.map.get(DISMISS_QUEUE_STORAGE_KEY) ?? '[]') as unknown;

describe('dismiss queue', () => {
  it('CHL-R22: 무시 응답은 dismiss를 부르고 실패하면 대기열에 남겨 다음 실행 때 보낸다', async () => {
    const store = memoryStore();
    let online = false;
    const dismiss = jest.fn(async (_runId: string) => {
      if (!online) throw new Error('offline');
    });
    // 첫 실행: 오프라인이라 실패 → 기기에 runId만 남는다
    await createDismissQueue({ store, dismiss }).dismiss(R1);
    expect(dismiss).toHaveBeenCalledWith(R1);
    expect(stored(store)).toEqual([R1]);

    // 다음 실행(새 인스턴스): 앱을 열 때 flush가 보내고 지운다
    online = true;
    dismiss.mockClear();
    await createDismissQueue({ store, dismiss }).flush();
    expect(dismiss).toHaveBeenCalledWith(R1);
    expect(store.map.has(DISMISS_QUEUE_STORAGE_KEY)).toBe(false);
  });

  it('CHL-R22: 성공하면 대기열에 남기지 않는다', async () => {
    const store = memoryStore();
    const dismiss = jest.fn(async (_runId: string) => undefined);
    await createDismissQueue({ store, dismiss }).dismiss(R1);
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(store.map.has(DISMISS_QUEUE_STORAGE_KEY)).toBe(false);
  });

  it('CHL-R22: 순서대로 보내다 실패하면 멈추고 남은 것을 둔다. 같은 회차는 한 번만 남긴다', async () => {
    const store = memoryStore();
    store.map.set(DISMISS_QUEUE_STORAGE_KEY, JSON.stringify([R1, R2]));
    const dismiss = jest.fn(async (runId: string) => {
      if (runId === R2) throw new Error('offline');
    });
    const q = createDismissQueue({ store, dismiss });
    await q.flush();
    expect(stored(store)).toEqual([R2]);
    await q.dismiss(R2);
    expect(stored(store)).toEqual([R2]);
  });

  it('CHL-R22: 대기열은 상한까지만 두고 오래된 것부터 버린다. 깨진 값은 빈 목록으로 본다', async () => {
    const store = memoryStore();
    const dismiss = jest.fn(async (_runId: string) => {
      throw new Error('offline');
    });
    const q = createDismissQueue({ store, dismiss });
    const ids = Array.from(
      { length: DISMISS_QUEUE_MAX + 2 },
      (_, i) => `7a9d1e22-8b4c-4f60-a1d3-${String(i).padStart(12, '0')}`,
    );
    for (const id of ids) await q.dismiss(id);
    expect(stored(store)).toEqual(ids.slice(-DISMISS_QUEUE_MAX));

    store.map.set(DISMISS_QUEUE_STORAGE_KEY, '{broken');
    dismiss.mockClear();
    await q.flush();
    expect(dismiss).not.toHaveBeenCalled();
  });

  it('CHL-R22: 저장소가 실패해도 dismiss는 한 번 부른다(거부를 남기지 않는다)', async () => {
    const store = memoryStore();
    store.getItemAsync.mockRejectedValue(new Error('io'));
    store.setItemAsync.mockRejectedValue(new Error('io'));
    const dismiss = jest.fn(async (_runId: string) => undefined);
    await expect(createDismissQueue({ store, dismiss }).dismiss(R1)).resolves.toBeUndefined();
    expect(dismiss).toHaveBeenCalledWith(R1);
  });
});
