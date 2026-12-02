import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';

import type { ChallengeField } from '@/src/features/challenges';

import { createLastValuesStore, type LastValues } from './last-values';

// 기기 저장소(AsyncStorage)를 last-values.ts에 이어 주는 연결부(REC-R19). 판단은 last-values.ts.
export const lastValuesStore = createLastValuesStore(AsyncStorage);

/** 로그아웃·계정 삭제 정리: 기기에 저장한 지난 입력값을 모두 지운다(REC-R19). */
export const clearLastValues = (): Promise<void> => lastValuesStore.clearAll();

/** 기록을 대기열에 저장한 뒤: 고르기·예/아니요 값만 기기에 남긴다(REC-R19). 실패는 부르는 쪽이 무시한다. */
export const rememberLastValues = (
  userId: string,
  challengeId: string,
  fields: readonly ChallengeField[],
  values: Record<string, unknown>,
): Promise<void> => lastValuesStore.save(userId, challengeId, fields, values);

/** 챌린지 종료: 끝나지 않은 참여 챌린지 목록에서 빠진 챌린지의 지난 입력값을 지운다(REC-R19). */
export const pruneLastValues = (userId: string, challengeIds: readonly string[]): Promise<void> =>
  lastValuesStore.keepOnly(userId, challengeIds);

/**
 * 촬영 모달: 이 챌린지의 지난 입력값을 한 번 읽는다(촬영하는 동안 읽어 두고 한 화면이 열릴 때 처음 값으로 쓴다).
 * 읽기 실패는 빈 값으로 본다(미리 채우기는 편의일 뿐이다).
 */
export function useLastValues(userId: string | null, challengeId: string): LastValues {
  const [values, setValues] = useState<LastValues>({});
  useEffect(() => {
    if (userId === null) return;
    let alive = true;
    void lastValuesStore
      .load(userId, challengeId)
      .then((v) => {
        if (alive) setValues(v);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [userId, challengeId]);
  return values;
}
