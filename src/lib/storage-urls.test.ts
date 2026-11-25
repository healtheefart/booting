import type { SupabaseClient } from '@supabase/supabase-js';
import { createSignedUrlMap } from './storage-urls';

function fakeClient(result: unknown) {
  const createSignedUrls = jest.fn(async (_p: string[], _e: number) => result);
  const from = jest.fn((_b: string) => ({ createSignedUrls }));
  return { client: { storage: { from } } as unknown as SupabaseClient, from, createSignedUrls };
}

describe('createSignedUrlMap', () => {
  it('GRP-R9: 경로들을 한 번에 서명 URL(3600초)로 바꾼다', async () => {
    const { client, from, createSignedUrls } = fakeClient({
      data: [
        { path: 'a/avatar.jpg', signedUrl: 'https://x/a', error: null },
        { path: 'b/avatar.jpg', signedUrl: null, error: 'not found' },
      ],
      error: null,
    });
    const map = await createSignedUrlMap(client, 'avatars', ['a/avatar.jpg', 'b/avatar.jpg', 'a/avatar.jpg']);
    expect(map).toEqual({ 'a/avatar.jpg': 'https://x/a' });
    expect(from).toHaveBeenCalledWith('avatars');
    expect(createSignedUrls).toHaveBeenCalledWith(['a/avatar.jpg', 'b/avatar.jpg'], 3600);
  });

  it('AUTH-R5: 경로가 없으면 서버를 부르지 않는다', async () => {
    const { client, createSignedUrls } = fakeClient({ data: [], error: null });
    await expect(createSignedUrlMap(client, 'avatars', [])).resolves.toEqual({});
    expect(createSignedUrls).not.toHaveBeenCalled();
  });

  it('AUTH-R5: 서버 오류나 틀린 응답이면 던져서 빈 결과가 캐시에 남지 않게 한다(다시 시도 가능)', async () => {
    const a = fakeClient({ data: null, error: { message: 'boom' } });
    await expect(createSignedUrlMap(a.client, 'avatars', ['a'])).rejects.toThrow();
    const b = fakeClient({ data: [{ nope: 1 }], error: null });
    await expect(createSignedUrlMap(b.client, 'avatars', ['a'])).rejects.toThrow();
  });
});
