import { readFileSync } from 'fs';
import { join } from 'path';

import AsyncStorage from '@react-native-async-storage/async-storage';

import type { ChallengeField } from '@/src/features/challenges';

import { createLastValuesStore, nextChoice, pickLastValues, prefillValues } from './last-values';
import { clearLastValues, lastValuesStore } from './last-values-instance';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const field = (key: string, over: Partial<ChallengeField> = {}): ChallengeField => ({
  key,
  label: key,
  kind: 'number',
  unit: null,
  options: null,
  required: false,
  sort_order: 0,
  ...over,
});

const fields: ChallengeField[] = [
  field('금액', { kind: 'number', unit: '원' }),
  field('거리', { kind: 'number', unit: 'km' }),
  field('한마디', { kind: 'text' }),
  field('기분', { kind: 'select', options: ['좋음', '보통'] }),
  field('운동함', { kind: 'boolean' }),
];

const store = createLastValuesStore(AsyncStorage);

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe('지난 입력값 미리 채우기(REC-R19, #208)', () => {
  it('REC-R19: 고르기·예/아니요만 저장하고 숫자·짧은 글·메모는 저장하지 않음', async () => {
    const values = { 금액: 12000, 거리: 3.5, 한마디: '오늘 힘들었다', 기분: '좋음', 운동함: false, memo: '메모' };
    expect(pickLastValues(fields, values)).toEqual({ 기분: '좋음', 운동함: false });

    await store.save('u1', 'c1', fields, values);
    const raw = await AsyncStorage.getItem('booting.last-values.u1.c1');
    expect(raw).not.toBeNull();
    // 기기에 남는 글자에도 숫자·짧은 글·메모 값이 없다
    expect(raw).not.toMatch(/12000|3\.5|오늘 힘들었다|메모/);
    expect(await store.load('u1', 'c1')).toEqual({ 기분: '좋음', 운동함: false });

    // 남길 값이 없으면(모두 비움) 지난 값도 지워 다음에 채우지 않는다
    await store.save('u1', 'c1', fields, { 금액: 5000 });
    expect(await AsyncStorage.getAllKeys()).toEqual([]);
  });

  it('REC-R19: 저장 키는 사용자별(다른 사용자 값을 읽지 않음)', async () => {
    await store.save('u1', 'c1', fields, { 기분: '좋음' });
    expect(await AsyncStorage.getAllKeys()).toEqual(['booting.last-values.u1.c1']);
    expect(await store.load('u2', 'c1')).toEqual({});
    expect(await store.load('u1', 'c1')).toEqual({ 기분: '좋음' });
  });

  it('REC-R19: 로그아웃·계정 삭제 정리에서 지난 입력값을 지움', async () => {
    await lastValuesStore.save('u1', 'c1', fields, { 기분: '좋음' });
    await lastValuesStore.save('u2', 'c2', fields, { 운동함: true });
    await AsyncStorage.setItem('booting.camera-prefs', '{}');
    await clearLastValues();
    // 모든 사용자의 지난 값을 지우고 다른 기기 설정은 남긴다
    expect(await AsyncStorage.getAllKeys()).toEqual(['booting.camera-prefs']);

    // 설정의 로그아웃과 계정 삭제 정리(clearQueue)가 이 함수를 부른다
    for (const path of ['app/(modals)/settings.tsx', 'app/(modals)/settings/delete-account.tsx']) {
      const src = readFileSync(join(__dirname, '../../..', path), 'utf8');
      const block = /clearQueue: async \(\) => \{([\s\S]*?)\n\s*\},/.exec(src)?.[1] ?? '';
      expect(block).toMatch(/await clearLastValues\(\);/);
    }
  });

  it('REC-R19: 촬영 문맥에서 빠진(끝난) 챌린지의 지난 입력값을 지움', async () => {
    await store.save('u1', 'c1', fields, { 기분: '좋음' });
    await store.save('u1', 'c2', fields, { 기분: '보통' });
    await store.save('u2', 'c3', fields, { 운동함: true });
    // 끝나지 않은 참여 챌린지가 c1뿐이면 c2의 지난 값을 지운다(다른 사용자 것은 건드리지 않음)
    await store.keepOnly('u1', ['c1']);
    expect((await AsyncStorage.getAllKeys()).slice().sort()).toEqual([
      'booting.last-values.u1.c1',
      'booting.last-values.u2.c3',
    ]);
    // 참여 챌린지가 모두 끝나면 이 사용자의 지난 값을 모두 지운다
    await store.keepOnly('u1', []);
    expect(await AsyncStorage.getAllKeys()).toEqual(['booting.last-values.u2.c3']);
  });

  it('REC-R19: 지난 값이 지금 선택지에 없으면 채우지 않음', () => {
    const now: ChallengeField[] = [
      field('기분', { kind: 'select', options: ['최고', '보통'] }),
      field('운동함', { kind: 'boolean' }),
      // 고르기에서 짧은 글로 바뀐 항목은 채우지 않는다
      field('장소', { kind: 'text' }),
    ];
    const stored = { 기분: '좋음', 운동함: true, 장소: '헬스장', 사라진항목: '예' };
    expect(prefillValues(now, stored)).toEqual({ 운동함: true });
    expect(prefillValues(now, { 기분: '보통', 운동함: 'true' })).toEqual({ 기분: '보통' });
    expect(prefillValues(now, {})).toEqual({});
  });

  it('REC-R19: 미리 채운 값은 다른 값으로 바꾸고, 필수가 아니면 다시 눌러 지울 수 있음', () => {
    expect(nextChoice('좋음', '보통', false)).toBe('보통');
    expect(nextChoice('좋음', '좋음', false)).toBeUndefined();
    expect(nextChoice(true, true, false)).toBeUndefined();
    expect(nextChoice(true, false, true)).toBe(false);
    // 필수 항목은 다시 눌러도 그대로(다른 값으로 바꿀 수는 있다)
    expect(nextChoice('좋음', '좋음', true)).toBe('좋음');
  });

  it('REC-R19: 깨진 저장분은 채우지 않음', async () => {
    await AsyncStorage.setItem('booting.last-values.u1.c1', '{깨짐');
    expect(await store.load('u1', 'c1')).toEqual({});
    await AsyncStorage.setItem('booting.last-values.u1.c1', '["좋음"]');
    expect(await store.load('u1', 'c1')).toEqual({});
  });
});
