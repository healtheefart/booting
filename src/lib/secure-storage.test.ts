import {
  CHUNK_BYTES,
  createSecureStorage,
  splitByBytes,
  toSecureStoreKey,
  type SecureStoreLike,
} from './secure-storage';

/** 실제 SecureStore처럼 키 문자와 값 크기를 검사하는 가짜 저장소 */
function fakeStore(): SecureStoreLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  const checkKey = (key: string) => {
    if (!/^[A-Za-z0-9._-]+$/.test(key)) throw new Error(`허용되지 않는 키: ${key}`);
  };
  return {
    data,
    async getItemAsync(key) {
      checkKey(key);
      return data.get(key) ?? null;
    },
    async setItemAsync(key, value) {
      checkKey(key);
      if (new TextEncoder().encode(value).length > 2048) throw new Error('값이 너무 커요');
      data.set(key, value);
    },
    async deleteItemAsync(key) {
      checkKey(key);
      data.delete(key);
    },
  };
}

const utf8Length = (s: string) => new TextEncoder().encode(s).length;
const SUPABASE_KEY = 'sb-abcdefghijklmnop-auth-token';

describe('toSecureStoreKey', () => {
  it('AUTH-R8: Supabase 세션 키처럼 허용 문자만 있으면 그대로 쓴다', () => {
    expect(toSecureStoreKey(SUPABASE_KEY)).toBe(SUPABASE_KEY);
    expect(toSecureStoreKey('a.b-c')).toBe('a.b-c');
  });

  it('AUTH-R8: 허용되지 않는 문자는 허용 문자로 바꾸고, 서로 다른 키는 서로 다른 키가 된다', () => {
    const keys = ['a:b', 'a_b', 'a b', 'a/b', 'a_3a_b', '세션', 'a__b'];
    const out = keys.map(toSecureStoreKey);
    for (const k of out) expect(k).toMatch(/^[A-Za-z0-9._-]+$/);
    expect(new Set(out).size).toBe(keys.length);
  });

  it('AUTH-R8: 빈 키는 쓸 수 없다', () => {
    expect(() => toSecureStoreKey('')).toThrow();
  });
});

describe('splitByBytes', () => {
  it('AUTH-R8: 조각마다 UTF-8 바이트 상한을 넘지 않고, 이어 붙이면 원래 값이다', () => {
    const value = 'a'.repeat(5000) + '가나다🙂'.repeat(300);
    const chunks = splitByBytes(value, 100);
    for (const c of chunks) expect(utf8Length(c)).toBeLessThanOrEqual(100);
    expect(chunks.join('')).toBe(value);
  });

  it('AUTH-R8: 서로게이트 쌍(이모지)을 가르지 않는다', () => {
    const chunks = splitByBytes('🙂🙂🙂', 5);
    expect(chunks).toEqual(['🙂', '🙂', '🙂']);
  });

  it('AUTH-R8: 빈 값은 빈 조각 하나다', () => {
    expect(splitByBytes('', 100)).toEqual(['']);
  });

  it('AUTH-R8: 기본 조각 크기는 SecureStore 상한 2048바이트보다 작다', () => {
    expect(CHUNK_BYTES).toBeLessThan(2048);
  });
});

describe('createSecureStorage', () => {
  it('AUTH-R8: 짧은 값을 저장하고 그대로 읽는다', async () => {
    const storage = createSecureStorage(fakeStore());
    await storage.setItem(SUPABASE_KEY, '{"a":1}');
    expect(await storage.getItem(SUPABASE_KEY)).toBe('{"a":1}');
  });

  it('AUTH-R8: 없는 키는 null이다', async () => {
    expect(await createSecureStorage(fakeStore()).getItem('없음')).toBeNull();
  });

  it('AUTH-R8: 2048바이트보다 긴 세션도 조각으로 나눠 저장하고 복원한다', async () => {
    const store = fakeStore();
    const storage = createSecureStorage(store);
    const session = JSON.stringify({ access_token: 'x'.repeat(6000), user: { name: '홍길동🙂' } });
    await storage.setItem(SUPABASE_KEY, session);
    expect(store.data.size).toBeGreaterThan(3);
    expect(await storage.getItem(SUPABASE_KEY)).toBe(session);
  });

  it('AUTH-R8: 값이 짧아져 조각 수가 줄면 남은 조각을 지운다', async () => {
    const store = fakeStore();
    const storage = createSecureStorage(store);
    await storage.setItem(SUPABASE_KEY, 'x'.repeat(10000));
    const before = store.data.size;
    await storage.setItem(SUPABASE_KEY, 'short');
    expect(store.data.size).toBeLessThan(before);
    expect(store.data.size).toBe(2); // 조각 수 + 조각 1개
    expect(await storage.getItem(SUPABASE_KEY)).toBe('short');
  });

  it('AUTH-R8: removeItem은 조각까지 모두 지운다', async () => {
    const store = fakeStore();
    const storage = createSecureStorage(store);
    await storage.setItem(SUPABASE_KEY, 'x'.repeat(10000));
    await storage.removeItem(SUPABASE_KEY);
    expect(store.data.size).toBe(0);
    expect(await storage.getItem(SUPABASE_KEY)).toBeNull();
  });

  it('AUTH-R8: 키마다 조각이 섞이지 않는다', async () => {
    const storage = createSecureStorage(fakeStore());
    await storage.setItem('k', 'x'.repeat(5000));
    await storage.setItem('k-code-verifier', 'verifier');
    await storage.removeItem('k-code-verifier');
    expect(await storage.getItem('k')).toBe('x'.repeat(5000));
  });

  it('AUTH-R8: 조각 하나가 없어진 깨진 값은 null로 본다(다시 로그인)', async () => {
    const store = fakeStore();
    const storage = createSecureStorage(store);
    await storage.setItem(SUPABASE_KEY, 'x'.repeat(5000));
    const someChunk = [...store.data.keys()].find((k) => k !== SUPABASE_KEY)!;
    store.data.delete(someChunk);
    expect(await storage.getItem(SUPABASE_KEY)).toBeNull();
  });

  it('AUTH-R8: 조각 수 자리가 숫자가 아니면 null로 본다', async () => {
    const store = fakeStore();
    store.data.set(SUPABASE_KEY, 'not-a-number');
    expect(await createSecureStorage(store).getItem(SUPABASE_KEY)).toBeNull();
  });

  it('AUTH-R8: 허용되지 않는 문자가 있는 키도 저장·삭제된다', async () => {
    const storage = createSecureStorage(fakeStore());
    await storage.setItem('a:b/c', 'v');
    expect(await storage.getItem('a:b/c')).toBe('v');
    await storage.removeItem('a:b/c');
    expect(await storage.getItem('a:b/c')).toBeNull();
  });
});

/** 작업마다 매크로태스크를 한 번 양보하는 가짜 저장소(동시 호출이 서로 끼어들게 한다). failOn이 true를 돌려주면 그 쓰기에서 실패한다. */
function slowStore(failOn?: (key: string, value: string) => boolean): SecureStoreLike & { data: Map<string, string> } {
  const inner = fakeStore();
  const tick = () => new Promise((r) => setTimeout(r, 0));
  return {
    data: inner.data,
    async getItemAsync(key) {
      await tick();
      return inner.getItemAsync(key);
    },
    async setItemAsync(key, value) {
      await tick();
      if (failOn?.(key, value)) throw new Error('쓰기 실패');
      return inner.setItemAsync(key, value);
    },
    async deleteItemAsync(key) {
      await tick();
      return inner.deleteItemAsync(key);
    },
  };
}

describe('createSecureStorage 원자성', () => {
  it('AUTH-R8: 새 조각을 쓰다 실패하면 setItem은 실패하고 옛 값이 그대로 읽힌다', async () => {
    let failing = false;
    let writes = 0;
    const store = slowStore(() => failing && ++writes === 2);
    const storage = createSecureStorage(store, 100);
    const oldValue = 'o'.repeat(250);
    await storage.setItem(SUPABASE_KEY, oldValue);
    const before = new Map(store.data);

    failing = true;
    await expect(storage.setItem(SUPABASE_KEY, 'n'.repeat(250))).rejects.toThrow('쓰기 실패');
    expect(await storage.getItem(SUPABASE_KEY)).toBe(oldValue);
    // 쓰다 만 새 세대 조각은 치운다
    expect(store.data).toEqual(before);
  });

  it('AUTH-R8: 기준 키 기록에서 실패해도 옛 값이 그대로 읽힌다', async () => {
    let failing = false;
    const store = slowStore((key) => failing && key === SUPABASE_KEY);
    const storage = createSecureStorage(store, 100);
    await storage.setItem(SUPABASE_KEY, 'o'.repeat(250));
    failing = true;
    await expect(storage.setItem(SUPABASE_KEY, 'n'.repeat(50))).rejects.toThrow('쓰기 실패');
    expect(await storage.getItem(SUPABASE_KEY)).toBe('o'.repeat(250));
  });

  it('AUTH-R8: 같은 키에 동시 setItem 두 개 뒤 마지막 값이 깨지지 않고 조각도 남지 않는다', async () => {
    const store = slowStore();
    const storage = createSecureStorage(store, 100);
    const first = 'a'.repeat(350);
    const last = 'b'.repeat(120);
    await Promise.all([storage.setItem(SUPABASE_KEY, first), storage.setItem(SUPABASE_KEY, last)]);
    expect(await storage.getItem(SUPABASE_KEY)).toBe(last);
    expect(store.data.size).toBe(1 + 2); // 기준 키 + 조각 2개
  });

  it('AUTH-R8: 동시 setItem과 removeItem은 부른 순서대로 처리된다', async () => {
    const store = slowStore();
    const storage = createSecureStorage(store, 100);
    await Promise.all([storage.setItem(SUPABASE_KEY, 'x'.repeat(300)), storage.removeItem(SUPABASE_KEY)]);
    expect(await storage.getItem(SUPABASE_KEY)).toBeNull();
    expect(store.data.size).toBe(0);

    await Promise.all([storage.removeItem(SUPABASE_KEY), storage.setItem(SUPABASE_KEY, 'y'.repeat(300))]);
    expect(await storage.getItem(SUPABASE_KEY)).toBe('y'.repeat(300));
  });

  it('AUTH-R8: 값을 여러 번 바꿔도 옛 세대 조각이 남지 않는다', async () => {
    const store = slowStore();
    const storage = createSecureStorage(store, 100);
    for (const n of [450, 120, 300, 50]) await storage.setItem(SUPABASE_KEY, 'z'.repeat(n));
    const keys = [...store.data.keys()].filter((k) => k !== SUPABASE_KEY);
    expect(keys).toHaveLength(1);
    expect(keys[0]).toMatch(new RegExp(`^${SUPABASE_KEY}_g\\d+_c0$`));
    const gens = new Set(keys.map((k) => /_g(\d+)_c\d+$/.exec(k)?.[1]));
    expect(gens.size).toBe(1);
    expect(await storage.getItem(SUPABASE_KEY)).toBe('z'.repeat(50));
  });

  it('AUTH-R8: 조각 키는 어떤 키의 기준 키와도 겹치지 않는다', async () => {
    const store = fakeStore();
    const storage = createSecureStorage(store, 100);
    await storage.setItem('k', 'v'.repeat(250));
    const chunkKeys = [...store.data.keys()].filter((k) => k !== 'k');
    // 조각 키 모양의 원래 키는 다른 저장 키로 바뀐다
    for (const ck of chunkKeys) expect(toSecureStoreKey(ck)).not.toBe(ck);
    for (const ck of chunkKeys) await storage.setItem(ck, 'other');
    expect(await storage.getItem('k')).toBe('v'.repeat(250));
  });
});
