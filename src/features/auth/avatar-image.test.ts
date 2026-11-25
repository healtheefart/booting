import { AVATAR_QUALITY, AVATAR_SIZE, createAvatarPicker, createAvatarPreparer } from './avatar-image';

describe('createAvatarPreparer', () => {
  it('AUTH-R5: 512px JPEG로 줄인 파일의 바이트와 크기를 돌려준다', async () => {
    const bytes = new ArrayBuffer(1234);
    const resizeToJpeg = jest.fn(async (_u: string, _w: number, _q: number) => 'file:///small.jpg');
    const readBytes = jest.fn(async (_u: string) => bytes);
    const prepare = createAvatarPreparer({ resizeToJpeg, readBytes });
    await expect(prepare('file:///big.png')).resolves.toEqual({ body: bytes, size: 1234 });
    expect(resizeToJpeg).toHaveBeenCalledWith('file:///big.png', AVATAR_SIZE, AVATAR_QUALITY);
    expect(AVATAR_SIZE).toBe(512);
    expect(readBytes).toHaveBeenCalledWith('file:///small.jpg');
  });

  it('AUTH-R5: 줄이기나 읽기가 실패하면 그대로 던진다', async () => {
    const prepare = createAvatarPreparer({
      resizeToJpeg: async () => {
        throw new Error('x');
      },
      readBytes: async () => new ArrayBuffer(0),
    });
    await expect(prepare('file:///a.jpg')).rejects.toThrow('x');
  });
});

describe('createAvatarPicker', () => {
  it('AUTH-R5: 고른 사진의 uri를 돌려준다', async () => {
    const pick = createAvatarPicker(async () => ({ canceled: false, assets: [{ uri: 'file:///p.jpg' }] }));
    await expect(pick()).resolves.toBe('file:///p.jpg');
  });

  it('AUTH-R5: 취소하거나 결과가 비었으면 null', async () => {
    await expect(createAvatarPicker(async () => ({ canceled: true, assets: [{ uri: 'x' }] }))()).resolves.toBeNull();
    await expect(createAvatarPicker(async () => ({ canceled: false, assets: [] }))()).resolves.toBeNull();
    await expect(createAvatarPicker(async () => ({ canceled: false, assets: null }))()).resolves.toBeNull();
  });
});
