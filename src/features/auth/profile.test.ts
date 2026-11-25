import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchProfile, parseProfile, updateLargeText } from './profile';

const row = {
  id: 'u1',
  nickname: '부팅이',
  avatar_url: 'u1/avatar.jpg',
  large_text: false,
  age_confirmed_at: '2026-11-25T00:00:00Z',
};

describe('parseProfile', () => {
  it('AUTH-R3: profiles 행을 필요한 열만 남겨 읽는다', () => {
    expect(parseProfile({ ...row, last_seen_at: 'x' })).toEqual(row);
    expect(parseProfile({ ...row, nickname: null, avatar_url: null, age_confirmed_at: null })).toEqual({
      ...row,
      nickname: null,
      avatar_url: null,
      age_confirmed_at: null,
    });
  });

  it('AUTH-R3: 모양이 틀린 행은 거부한다', () => {
    expect(() => parseProfile({ ...row, large_text: 'yes' })).toThrow();
    expect(() => parseProfile({ nickname: 'x' })).toThrow();
    expect(() => parseProfile(null)).toThrow();
  });
});

function fakeClient(result: { data: unknown; error: unknown }) {
  const eq = jest.fn(async (_c: string, _v: string) => ({ error: result.error }));
  const maybeSingle = jest.fn(async () => result);
  const select = jest.fn((_cols: string) => ({ eq: () => ({ maybeSingle }) }));
  const update = jest.fn((_v: unknown) => ({ eq }));
  const from = jest.fn((_t: string) => ({ select, update }));
  return { client: { from } as unknown as SupabaseClient, from, select, update, eq };
}

describe('fetchProfile', () => {
  it('AUTH-R3: 본인 행을 읽어 돌려준다', async () => {
    const t = fakeClient({ data: row, error: null });
    await expect(fetchProfile(t.client, 'u1')).resolves.toEqual(row);
    expect(t.from).toHaveBeenCalledWith('profiles');
    expect(t.select).toHaveBeenCalledWith('id, nickname, avatar_url, large_text, age_confirmed_at');
  });

  it('AUTH-R3: 행이 없으면 null, 서버 오류는 던진다(온보딩으로 잘못 보내지 않는다)', async () => {
    await expect(fetchProfile(fakeClient({ data: null, error: null }).client, 'u1')).resolves.toBeNull();
    await expect(fetchProfile(fakeClient({ data: null, error: new Error('net') }).client, 'u1')).rejects.toThrow();
  });
});

describe('updateLargeText', () => {
  it('AUTH-R6: large_text를 본인 행에 저장한다', async () => {
    const t = fakeClient({ data: null, error: null });
    await updateLargeText(t.client, 'u1', true);
    expect(t.update).toHaveBeenCalledWith({ large_text: true });
    expect(t.eq).toHaveBeenCalledWith('id', 'u1');
  });

  it('AUTH-R6: 저장 실패는 던진다', async () => {
    await expect(
      updateLargeText(fakeClient({ data: null, error: new Error('x') }).client, 'u1', true),
    ).rejects.toThrow();
  });
});
