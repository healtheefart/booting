import type { ChallengeField } from '@/src/features/challenges';

import type { KeyValueStorage } from './context-cache';

// 지난 입력값 미리 채우기(REC-R19, #207 P-3, #208): 같은 챌린지에서 내가 마지막으로 저장한 값 가운데
// 고르기(select)·예/아니요(boolean) 항목만 기기에 남겨 다음 한 화면의 처음 값으로 쓴다.
// - 숫자(금액·합산)·짧은 글·메모는 남기지 않는다.
// - 서버가 아니라 기기에 사용자별 키로 저장하고, 로그아웃·계정 삭제와 챌린지 종료 때 지운다.
// - 기기 저장 방식과 주입은 촬영 문맥 캐시(context-cache.ts)와 같다.

/** 기기에 남기는 값: 항목 key → 고른 선택지 또는 예/아니요 */
export type LastValues = Record<string, string | boolean>;

const PREFIX = 'booting.last-values.';
const keyOf = (userId: string, challengeId: string) => `${PREFIX}${userId}.${challengeId}`;
const userPrefix = (userId: string) => `${PREFIX}${userId}.`;

/** 지금 항목에서 그 값이 유효한지: 고르기는 지금 선택지에 있는 글자, 예/아니요는 true·false */
const validFor = (f: ChallengeField, v: unknown): v is string | boolean =>
  (f.kind === 'select' && typeof v === 'string' && (f.options ?? []).includes(v)) ||
  (f.kind === 'boolean' && typeof v === 'boolean');

/** 저장할 값에서 고르기·예/아니요 항목의 유효한 값만 고른다. 나머지(숫자·짧은 글·메모)는 버린다. */
export function pickLastValues(fields: readonly ChallengeField[], values: Record<string, unknown>): LastValues {
  const out: LastValues = {};
  for (const f of fields) {
    const v = values[f.key];
    if (validFor(f, v)) out[f.key] = v;
  }
  return out;
}

/** 한 화면의 처음 값: 지난 값 가운데 지금도 같은 종류이고 지금 선택지에 있는 것만 채운다. */
export function prefillValues(fields: readonly ChallengeField[], stored: LastValues): Record<string, unknown> {
  return pickLastValues(fields, stored);
}

/** 선택지를 누를 때 다음 값: 다른 값을 누르면 바꾸고, 필수가 아닌 항목은 고른 것을 다시 누르면 비운다. */
export function nextChoice<T extends string | boolean>(current: unknown, pressed: T, required: boolean): T | undefined {
  return !required && current === pressed ? undefined : pressed;
}

/** 지난 입력값 저장에 쓰는 기기 저장소(AsyncStorage 중 쓰는 부분, 테스트에서 바꿔 끼운다). */
export type LastValuesStorage = KeyValueStorage & { getItem(key: string): Promise<string | null> };

export type LastValuesStore = {
  /** 기록을 저장한 뒤: 고르기·예/아니요 값만 남긴다. 남길 값이 없으면 지난 값도 지운다. */
  save(
    userId: string,
    challengeId: string,
    fields: readonly ChallengeField[],
    values: Record<string, unknown>,
  ): Promise<void>;
  /** 이 사용자의 이 챌린지 지난 값. 없거나 깨졌으면 빈 값. 다른 사용자의 키는 읽지 않는다. */
  load(userId: string, challengeId: string): Promise<LastValues>;
  /** 챌린지 종료: 이 사용자의 지난 값 가운데 `challengeIds`(끝나지 않은 참여 챌린지)에 없는 것을 지운다. */
  keepOnly(userId: string, challengeIds: readonly string[]): Promise<void>;
  /** 로그아웃·계정 삭제 정리: 모든 사용자의 지난 값을 지운다. */
  clearAll(): Promise<void>;
};

const parseStored = (raw: string | null): LastValues => {
  if (raw === null) return {};
  try {
    const v: unknown = JSON.parse(raw);
    if (typeof v !== 'object' || v === null || Array.isArray(v)) return {};
    return Object.fromEntries(
      Object.entries(v as Record<string, unknown>).filter(
        (e): e is [string, string | boolean] => typeof e[1] === 'string' || typeof e[1] === 'boolean',
      ),
    );
  } catch {
    return {};
  }
};

export function createLastValuesStore(storage: LastValuesStorage): LastValuesStore {
  return {
    async save(userId, challengeId, fields, values) {
      const picked = pickLastValues(fields, values);
      const key = keyOf(userId, challengeId);
      if (Object.keys(picked).length === 0) await storage.removeItem(key);
      else await storage.setItem(key, JSON.stringify(picked));
    },
    async load(userId, challengeId) {
      return parseStored(await storage.getItem(keyOf(userId, challengeId)));
    },
    async keepOnly(userId, challengeIds) {
      const keep = new Set(challengeIds.map((id) => keyOf(userId, id)));
      const drop = (await storage.getAllKeys()).filter((k) => k.startsWith(userPrefix(userId)) && !keep.has(k));
      if (drop.length > 0) await storage.multiRemove(drop);
    },
    async clearAll() {
      const keys = (await storage.getAllKeys()).filter((k) => k.startsWith(PREFIX));
      if (keys.length > 0) await storage.multiRemove(keys);
    },
  };
}
