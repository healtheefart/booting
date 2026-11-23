/**
 * Supabase auth 세션을 기기 보안 저장소(expo-secure-store)에 보관하는 어댑터(AUTH-R8).
 *
 * SecureStore는 값 하나가 약 2048바이트를 넘으면 저장에 실패할 수 있고(iOS 키체인 경고, 일부 Android),
 * 키에는 영숫자와 `.`, `-`, `_`만 쓸 수 있다. 그래서
 *   - 키: 허용 문자(`_` 제외)는 그대로 두고, 나머지 문자는 `_<코드포인트 16진수>_`로 바꾼다(서로 다른 키는 서로 다른 키가 된다).
 *   - 값: UTF-8 기준 CHUNK_BYTES 이하 조각으로 나눠 세대 번호를 붙인 `<키>_g<세대>_c<번호>`에 넣고,
 *     `<키>`(기준 키)에는 `<세대>:<조각 수>`를 넣는다.
 * 바뀐 키에서 `_`는 늘 `_<16진수>_` 묶음으로만 나오므로, 16진수가 아닌 `g`가 든 `_g<세대>_`가 있는 조각 키는
 * 어떤 키의 기준 키와도 겹치지 않는다.
 *
 * 쓰기 순서(원자성): 새 세대 조각을 모두 쓴다 → 기준 키를 새 세대로 바꾼다 → 옛 세대 조각을 지운다.
 * 기준 키를 바꾸기 전에 실패하면 옛 값이 그대로 읽힌다. 같은 키에 대한 읽기·쓰기·삭제는 어댑터 안에서
 * 부른 순서대로 하나씩 처리한다(동시에 부르면 조각이 섞이거나, 읽는 도중 옛 조각이 지워질 수 있다).
 */

/** expo-secure-store에서 쓰는 부분. 테스트에서는 가짜 객체를 넣는다. */
export type SecureStoreLike = {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
};

/** supabase-js `auth.storage`가 요구하는 모양 */
export type AuthStorage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

/** 조각 하나의 최대 UTF-8 바이트 수. SecureStore 상한(2048)보다 여유 있게 둔다. */
export const CHUNK_BYTES = 1800;

const ALLOWED = /[A-Za-z0-9.-]/;

export function toSecureStoreKey(key: string): string {
  if (key.length === 0) throw new Error('저장소 키가 비어 있어요.');
  let out = '';
  for (const ch of key) {
    out += ALLOWED.test(ch) ? ch : `_${ch.codePointAt(0)!.toString(16)}_`;
  }
  return out;
}

function utf8Bytes(codePoint: number): number {
  if (codePoint < 0x80) return 1;
  if (codePoint < 0x800) return 2;
  if (codePoint < 0x10000) return 3;
  return 4;
}

/** 값을 UTF-8 maxBytes 이하 조각으로 나눈다. 코드포인트(서로게이트 쌍) 중간에서는 자르지 않는다. */
export function splitByBytes(value: string, maxBytes: number = CHUNK_BYTES): string[] {
  const chunks: string[] = [];
  let current = '';
  let size = 0;
  for (const ch of value) {
    const n = utf8Bytes(ch.codePointAt(0)!);
    if (size + n > maxBytes && current !== '') {
      chunks.push(current);
      current = '';
      size = 0;
    }
    current += ch;
    size += n;
  }
  chunks.push(current);
  return chunks;
}

const chunkKey = (base: string, gen: number, index: number) => `${base}_g${gen}_c${index}`;

type Pointer = { gen: number; count: number };

async function readPointer(store: SecureStoreLike, base: string): Promise<Pointer | null> {
  const raw = await store.getItemAsync(base);
  const m = raw === null ? null : /^([1-9][0-9]*):([1-9][0-9]*)$/.exec(raw);
  if (!m) return null;
  return { gen: Number(m[1]), count: Number(m[2]) };
}

/** 조각을 지운다. 실패해도 값은 이미 맞으므로 남은 조각은 버려 둔다(다음 세대와 겹치지 않음). */
async function deleteChunks(store: SecureStoreLike, base: string, gen: number, count: number): Promise<void> {
  await Promise.allSettled(Array.from({ length: count }, (_, i) => store.deleteItemAsync(chunkKey(base, gen, i))));
}

export function createSecureStorage(store: SecureStoreLike, chunkBytes: number = CHUNK_BYTES): AuthStorage {
  /** 기준 키마다 마지막 작업. 다음 작업은 앞 작업이 끝난(성공·실패) 뒤 시작한다. */
  const tails = new Map<string, Promise<unknown>>();
  function serial<T>(base: string, op: () => Promise<T>): Promise<T> {
    const prev = tails.get(base) ?? Promise.resolve();
    const run = prev.then(op, op);
    const tail = run.then(
      () => undefined,
      () => undefined,
    );
    tails.set(base, tail);
    void tail.then(() => {
      if (tails.get(base) === tail) tails.delete(base);
    });
    return run;
  }

  return {
    getItem(key) {
      const base = toSecureStoreKey(key);
      return serial(base, async () => {
        const ptr = await readPointer(store, base);
        if (ptr === null) return null;
        let value = '';
        for (let i = 0; i < ptr.count; i += 1) {
          const part = await store.getItemAsync(chunkKey(base, ptr.gen, i));
          // 조각이 빠졌으면 깨진 값이다. 세션이 없는 것으로 보고 다시 로그인하게 한다.
          if (part === null) return null;
          value += part;
        }
        return value;
      });
    },

    setItem(key, value) {
      const base = toSecureStoreKey(key);
      return serial(base, async () => {
        const old = await readPointer(store, base);
        const gen = (old?.gen ?? 0) + 1;
        const chunks = splitByBytes(value, chunkBytes);
        try {
          for (let i = 0; i < chunks.length; i += 1) {
            await store.setItemAsync(chunkKey(base, gen, i), chunks[i]!);
          }
          await store.setItemAsync(base, `${gen}:${chunks.length}`);
        } catch (e) {
          // 기준 키는 아직 옛 세대를 가리킨다. 쓰다 만 새 세대 조각만 치우고 실패를 알린다.
          await deleteChunks(store, base, gen, chunks.length);
          throw e;
        }
        if (old) await deleteChunks(store, base, old.gen, old.count);
      });
    },

    removeItem(key) {
      const base = toSecureStoreKey(key);
      return serial(base, async () => {
        const old = await readPointer(store, base);
        await store.deleteItemAsync(base);
        if (old) await deleteChunks(store, base, old.gen, old.count);
      });
    },
  };
}
