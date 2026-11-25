import type { SupabaseClient } from '@supabase/supabase-js';
import {
  AVATAR_MAX_BYTES,
  OnboardingError,
  avatarPath,
  isAllowedAvatarSource,
  submitOnboarding,
  validateOnboarding,
} from './onboarding';

describe('validateOnboarding', () => {
  it('AUTH-R4: 닉네임 앞뒤 공백을 지우고 2~12자만 받는다', () => {
    expect(validateOnboarding({ nickname: '  부팅이  ', ageConfirmed: true })).toEqual({
      ok: true,
      nickname: '부팅이',
    });
    expect(validateOnboarding({ nickname: ' 가 ', ageConfirmed: true })).toMatchObject({
      ok: false,
      field: 'nickname',
    });
    expect(validateOnboarding({ nickname: '', ageConfirmed: true })).toMatchObject({ ok: false, field: 'nickname' });
    expect(validateOnboarding({ nickname: '가'.repeat(13), ageConfirmed: true })).toMatchObject({
      ok: false,
      field: 'nickname',
    });
  });

  it('AUTH-R11: 만 14세 확인을 체크하기 전에는 넘어가지 않는다', () => {
    expect(validateOnboarding({ nickname: '부팅이', ageConfirmed: false })).toMatchObject({ ok: false, field: 'age' });
  });
});

describe('avatar', () => {
  it('AUTH-R5: 아바타 경로는 {uid}/avatar.jpg', () => {
    expect(avatarPath('u1')).toBe('u1/avatar.jpg');
  });

  it('AUTH-R5: 기기 파일과 https 주소만 아바타 원본으로 쓴다', () => {
    expect(isAllowedAvatarSource('file:///a/b.jpg')).toBe(true);
    expect(isAllowedAvatarSource('content://media/1')).toBe(true);
    expect(isAllowedAvatarSource('https://k.kakaocdn.net/p.jpg')).toBe(true);
    expect(isAllowedAvatarSource('http://k.example/p.jpg')).toBe(false);
    expect(isAllowedAvatarSource('javascript:alert(1)')).toBe(false);
  });
});

function setup(opts: { rpcError?: unknown; uploadError?: unknown; size?: number } = {}) {
  const upload = jest.fn(async (_path: string, _body: unknown, _o: unknown) => ({ error: opts.uploadError ?? null }));
  const rpc = jest.fn(async (_n: string, _a: unknown) => ({ error: opts.rpcError ?? null }));
  const bucket = jest.fn((_b: string) => ({ upload }));
  const client = { rpc, storage: { from: bucket } } as unknown as SupabaseClient;
  const prepareAvatar = jest.fn(async (_uri: string) => ({ body: new ArrayBuffer(1), size: opts.size ?? 1000 }));
  return { client, upload, rpc, bucket, prepareAvatar };
}

const input = (avatarSource: string | null, nickname = '부팅이', ageConfirmed = true) => ({
  uid: 'u1',
  nickname,
  ageConfirmed,
  avatarSource,
});

describe('submitOnboarding', () => {
  it('AUTH-R5: 아바타를 줄여 avatars/{uid}/avatar.jpg에 올리고 RPC로 저장한다', async () => {
    const t = setup();
    await submitOnboarding({ client: t.client, prepareAvatar: t.prepareAvatar }, input('file:///p.jpg', ' 부팅이 '));
    expect(t.prepareAvatar).toHaveBeenCalledWith('file:///p.jpg');
    expect(t.bucket).toHaveBeenCalledWith('avatars');
    expect(t.upload).toHaveBeenCalledWith('u1/avatar.jpg', expect.any(ArrayBuffer), {
      contentType: 'image/jpeg',
      upsert: true,
    });
    expect(t.rpc).toHaveBeenCalledWith('complete_onboarding', { p_nickname: '부팅이', p_avatar_url: 'u1/avatar.jpg' });
  });

  it('AUTH-R5: 아바타가 없으면 올리지 않고 avatar_url은 null', async () => {
    const t = setup();
    await submitOnboarding({ client: t.client, prepareAvatar: t.prepareAvatar }, input(null));
    expect(t.upload).not.toHaveBeenCalled();
    expect(t.rpc).toHaveBeenCalledWith('complete_onboarding', { p_nickname: '부팅이', p_avatar_url: null });
  });

  it('AUTH-R4, R11: 검증에 실패하면 서버를 부르지 않는다', async () => {
    const t = setup();
    const deps = { client: t.client, prepareAvatar: t.prepareAvatar };
    await expect(submitOnboarding(deps, input(null, '가'))).rejects.toMatchObject({ code: 'invalid_nickname' });
    await expect(submitOnboarding(deps, input(null, '부팅이', false))).rejects.toMatchObject({
      code: 'age_not_confirmed',
    });
    expect(t.rpc).not.toHaveBeenCalled();
  });

  it('AUTH-R5: 2MB를 넘거나 허용되지 않은 원본이면 올리지 않고 닉네임도 저장하지 않는다', async () => {
    const big = setup({ size: AVATAR_MAX_BYTES + 1 });
    await expect(
      submitOnboarding({ client: big.client, prepareAvatar: big.prepareAvatar }, input('file:///p.jpg')),
    ).rejects.toMatchObject({ code: 'avatar_too_large' });
    expect(big.upload).not.toHaveBeenCalled();
    expect(big.rpc).not.toHaveBeenCalled();

    const bad = setup();
    await expect(
      submitOnboarding({ client: bad.client, prepareAvatar: bad.prepareAvatar }, input('http://x/p.jpg')),
    ).rejects.toMatchObject({ code: 'avatar_failed' });
    expect(bad.prepareAvatar).not.toHaveBeenCalled();
  });

  it('AUTH-R5: 준비·업로드가 실패하면 avatar_failed, 저장 RPC가 실패하면 save_failed', async () => {
    const prep = setup();
    prep.prepareAvatar.mockRejectedValueOnce(new Error('x'));
    await expect(
      submitOnboarding({ client: prep.client, prepareAvatar: prep.prepareAvatar }, input('file:///p.jpg')),
    ).rejects.toMatchObject({ code: 'avatar_failed' });

    const up = setup({ uploadError: new Error('x') });
    await expect(
      submitOnboarding({ client: up.client, prepareAvatar: up.prepareAvatar }, input('file:///p.jpg')),
    ).rejects.toMatchObject({ code: 'avatar_failed' });

    const rpcFail = setup({ rpcError: { message: 'boom' } });
    const err = await submitOnboarding(
      { client: rpcFail.client, prepareAvatar: rpcFail.prepareAvatar },
      input(null),
    ).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(OnboardingError);
    expect(err).toMatchObject({ code: 'save_failed' });

    const nick = setup({ rpcError: { message: 'invalid_nickname' } });
    await expect(
      submitOnboarding({ client: nick.client, prepareAvatar: nick.prepareAvatar }, input(null)),
    ).rejects.toMatchObject({ code: 'invalid_nickname' });
  });
});
