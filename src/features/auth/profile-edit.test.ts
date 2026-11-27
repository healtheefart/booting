import { QueryClient } from '@tanstack/react-query';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AVATAR_MAX_BYTES, OnboardingError } from './onboarding';
import { refreshAfterProfileSave, submitProfileEdit, validateProfileEdit } from './profile-edit';
import { authKeys } from './queryKeys';

describe('validateProfileEdit', () => {
  it('AUTH-R5: 프로필 수정에서 닉네임 2~12자 검증', () => {
    expect(validateProfileEdit({ nickname: '  새이름  ' })).toEqual({ ok: true, nickname: '새이름' });
    expect(validateProfileEdit({ nickname: ' 가 ' })).toEqual({ ok: false, code: 'invalid_nickname' });
    expect(validateProfileEdit({ nickname: '' })).toEqual({ ok: false, code: 'invalid_nickname' });
    expect(validateProfileEdit({ nickname: '가'.repeat(13) })).toEqual({ ok: false, code: 'invalid_nickname' });
    expect(validateProfileEdit({ nickname: '가'.repeat(12) })).toEqual({ ok: true, nickname: '가'.repeat(12) });
  });
});

function setup(opts: { updateError?: unknown; uploadError?: unknown; size?: number } = {}) {
  const upload = jest.fn(async (_path: string, _body: unknown, _o: unknown) => ({ error: opts.uploadError ?? null }));
  const bucket = jest.fn((_b: string) => ({ upload }));
  const eq = jest.fn(async (_c: string, _v: string) => ({ error: opts.updateError ?? null }));
  const update = jest.fn((_values: Record<string, unknown>) => ({ eq }));
  const from = jest.fn((_t: string) => ({ update }));
  const rpc = jest.fn();
  const client = { from, rpc, storage: { from: bucket } } as unknown as SupabaseClient;
  const prepareAvatar = jest.fn(async (_uri: string) => ({ body: new ArrayBuffer(1), size: opts.size ?? 1000 }));
  return { client, upload, bucket, from, update, eq, rpc, prepareAvatar, deps: { client, prepareAvatar } };
}

describe('submitProfileEdit', () => {
  it('AUTH-R5: 닉네임만 바꾸면 profiles의 nickname만 본인 행에 저장하고 사진은 올리지 않는다', async () => {
    const t = setup();
    await submitProfileEdit(t.deps, { uid: 'u1', nickname: ' 새이름 ', avatarSource: null });
    expect(t.upload).not.toHaveBeenCalled();
    expect(t.from).toHaveBeenCalledWith('profiles');
    expect(t.update).toHaveBeenCalledWith({ nickname: '새이름' });
    expect(t.eq).toHaveBeenCalledWith('id', 'u1');
    // 온보딩 RPC는 만 14세 확인 시각을 다시 쓰므로 부르지 않는다.
    expect(t.rpc).not.toHaveBeenCalled();
  });

  it('AUTH-R5: 새 사진을 고르면 줄여서 avatars/{uid}/avatar.jpg에 덮어쓰고 avatar_url도 저장한다', async () => {
    const t = setup();
    await submitProfileEdit(t.deps, { uid: 'u1', nickname: '새이름', avatarSource: 'file:///p.jpg' });
    expect(t.prepareAvatar).toHaveBeenCalledWith('file:///p.jpg');
    expect(t.bucket).toHaveBeenCalledWith('avatars');
    expect(t.upload).toHaveBeenCalledWith('u1/avatar.jpg', expect.any(ArrayBuffer), {
      contentType: 'image/jpeg',
      upsert: true,
    });
    expect(t.update).toHaveBeenCalledWith({ nickname: '새이름', avatar_url: 'u1/avatar.jpg' });
  });

  it('AUTH-R4, R5: 검증·사진 준비에 실패하면 서버에 아무것도 저장하지 않는다', async () => {
    const t = setup();
    await expect(submitProfileEdit(t.deps, { uid: 'u1', nickname: '가', avatarSource: null })).rejects.toMatchObject({
      code: 'invalid_nickname',
    });
    const big = setup({ size: AVATAR_MAX_BYTES + 1 });
    await expect(
      submitProfileEdit(big.deps, { uid: 'u1', nickname: '새이름', avatarSource: 'file:///p.jpg' }),
    ).rejects.toMatchObject({ code: 'avatar_too_large' });
    const bad = setup();
    await expect(
      submitProfileEdit(bad.deps, { uid: 'u1', nickname: '새이름', avatarSource: 'http://x/p.jpg' }),
    ).rejects.toMatchObject({ code: 'avatar_failed' });
    for (const x of [t, big, bad]) {
      expect(x.upload).not.toHaveBeenCalled();
      expect(x.update).not.toHaveBeenCalled();
    }
  });

  it('AUTH-R5: 업로드가 실패하면 avatar_failed로 닉네임도 저장하지 않고, 저장 실패는 save_failed', async () => {
    const up = setup({ uploadError: new Error('x') });
    await expect(
      submitProfileEdit(up.deps, { uid: 'u1', nickname: '새이름', avatarSource: 'file:///p.jpg' }),
    ).rejects.toMatchObject({ code: 'avatar_failed' });
    expect(up.update).not.toHaveBeenCalled();

    const fail = setup({ updateError: { code: '500', message: 'boom' } });
    const err = await submitProfileEdit(fail.deps, { uid: 'u1', nickname: '새이름', avatarSource: null }).catch(
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(OnboardingError);
    expect(err).toMatchObject({ code: 'save_failed' });
  });

  it('AUTH-R4: DB 닉네임 제약(check 위반)에 걸리면 invalid_nickname', async () => {
    const t = setup({ updateError: { code: '23514', message: 'profiles_nickname_check' } });
    await expect(
      submitProfileEdit(t.deps, { uid: 'u1', nickname: '새이름', avatarSource: null }),
    ).rejects.toMatchObject({ code: 'invalid_nickname' });
  });
});

describe('refreshAfterProfileSave', () => {
  it('AUTH-R5: 저장 뒤 프로필 캐시 갱신', async () => {
    const qc = new QueryClient();
    qc.setQueryData(authKeys.profile('u1'), { id: 'u1', nickname: '옛이름' });
    // 다른 화면의 닉네임·아바타 서명 URL 캐시도 낡으므로 함께 다시 읽게 한다.
    qc.setQueryData(['groups', 'avatars', 'u1/avatar.jpg'], { 'u1/avatar.jpg': 'https://old' });
    // 다시 읽기를 기다리지 않고 바로 돌아온다(오프라인이면 다시 읽기가 멈춘다).
    expect(refreshAfterProfileSave(qc)).toBeUndefined();
    expect(qc.getQueryState(authKeys.profile('u1'))?.isInvalidated).toBe(true);
    expect(qc.getQueryState(['groups', 'avatars', 'u1/avatar.jpg'])?.isInvalidated).toBe(true);
    qc.clear();
  });
});
