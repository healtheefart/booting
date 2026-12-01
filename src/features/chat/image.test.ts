import {
  CHAT_IMAGE,
  chatImagePath,
  createChatPhotoPicker,
  fitLongEdge,
  longEdgeResize,
  type ChatPhotoPickResult,
} from './image';

describe('chat image', () => {
  it('CHAT-R5: 4000×3000 → 1600×1200, 1200×800 → null, 세로 사진', () => {
    expect(fitLongEdge(4000, 3000)).toEqual({ width: 1600, height: 1200 });
    expect(fitLongEdge(1200, 800)).toBeNull();
    // 세로 사진은 높이가 긴 변이다
    expect(fitLongEdge(3000, 4000)).toEqual({ width: 1200, height: 1600 });
    // 딱 맞으면 줄이지 않는다, 나누어떨어지지 않으면 반올림
    expect(fitLongEdge(1600, 900)).toBeNull();
    expect(fitLongEdge(4032, 3024)).toEqual({ width: 1600, height: 1200 });
    expect(fitLongEdge(1000, 3001)).toEqual({ width: 533, height: 1600 });
    expect(fitLongEdge(800, 600, 400)).toEqual({ width: 400, height: 300 });
    // 크기를 모르면(0) 줄이지 않는다
    expect(fitLongEdge(0, 0)).toBeNull();
  });

  it('CHAT-R5: 사진 경로는 {group_id}/{message_id}.jpg', () => {
    expect(chatImagePath('g1', 'm1')).toBe('g1/m1.jpg');
    expect(CHAT_IMAGE).toEqual({
      bucket: 'chat-images',
      maxLongEdge: 1600,
      quality: 0.8,
      fallbackQualities: [0.6, 0.4],
      maxBytes: 2097152,
    });
  });

  it('CHAT-R5: 고른 사진 1장을 긴 변 1600px 이하 JPEG(품질 0.8)로 만들고, 취소하면 null', async () => {
    const toJpeg = jest.fn(async () => 'file:///small.jpg');
    const sizeOf = jest.fn(async () => 1000);
    const pick = (result: ChatPhotoPickResult) =>
      createChatPhotoPicker({ launch: async () => result, toJpeg, sizeOf })();

    await expect(
      pick({
        canceled: false,
        assets: [
          { uri: 'file:///big.heic', width: 4000, height: 3000 },
          { uri: 'file:///second.jpg', width: 10, height: 10 },
        ],
      }),
    ).resolves.toEqual({ uri: 'file:///small.jpg', tooLarge: false });
    expect(sizeOf).toHaveBeenLastCalledWith('file:///small.jpg');
    // 긴 변 하나만 넘긴다(비율은 manipulator가 지킨다)
    expect(toJpeg).toHaveBeenLastCalledWith('file:///big.heic', { width: 1600 }, 0.8);

    // 세로 사진은 높이만
    await pick({ canceled: false, assets: [{ uri: 'file:///tall.jpg', width: 3000, height: 4000 }] });
    expect(toJpeg).toHaveBeenLastCalledWith('file:///tall.jpg', { height: 1600 }, 0.8);

    // 이미 작은 사진도 JPEG로 다시 저장한다(크기는 그대로)
    await pick({ canceled: false, assets: [{ uri: 'file:///small.png', width: 800, height: 600 }] });
    expect(toJpeg).toHaveBeenLastCalledWith('file:///small.png', null, 0.8);
    expect(toJpeg).toHaveBeenCalledTimes(3);

    await expect(pick({ canceled: true, assets: null })).resolves.toBeNull();
    await expect(pick({ canceled: false, assets: [] })).resolves.toBeNull();
    expect(toJpeg).toHaveBeenCalledTimes(3);
  });

  it('CHAT-R5: 줄이기는 긴 변 하나만 정해 찌그러지지 않게 한다', () => {
    expect(longEdgeResize(4000, 3000)).toEqual({ width: 1600 });
    expect(longEdgeResize(3000, 4000)).toEqual({ height: 1600 });
    expect(longEdgeResize(4000, 4000)).toEqual({ width: 1600 });
    expect(longEdgeResize(1200, 800)).toBeNull();
    expect(longEdgeResize(0, 0)).toBeNull();
  });

  /** 품질마다 다른 파일을 만들고, 그 파일 크기를 sizes에서 돌려주는 가짜 */
  function sizedPicker(sizes: Record<number, number>) {
    const toJpeg = jest.fn(async (_uri: string, _r: unknown, quality: number) => `file:///q${quality}.jpg`);
    const sizeOf = jest.fn(async (uri: string) => sizes[Number(/q([\d.]+)\.jpg/.exec(uri)?.[1])] ?? 0);
    const pick = createChatPhotoPicker({
      launch: async () => ({ canceled: false, assets: [{ uri: 'file:///big.jpg', width: 4000, height: 3000 }] }),
      toJpeg,
      sizeOf,
    });
    return { pick, toJpeg };
  }

  it('CHAT-R5: 2MB를 넘으면 품질을 낮춰 다시 저장', async () => {
    const over = CHAT_IMAGE.maxBytes + 1;
    const a = sizedPicker({ 0.8: over, 0.6: CHAT_IMAGE.maxBytes });
    await expect(a.pick()).resolves.toEqual({ uri: 'file:///q0.6.jpg', tooLarge: false });
    expect(a.toJpeg.mock.calls.map((c) => c[2])).toEqual([0.8, 0.6]);
    // 줄이기 크기는 매번 같다
    expect(a.toJpeg.mock.calls.map((c) => c[1])).toEqual([{ width: 1600 }, { width: 1600 }]);

    const b = sizedPicker({ 0.8: over, 0.6: over, 0.4: 500_000 });
    await expect(b.pick()).resolves.toEqual({ uri: 'file:///q0.4.jpg', tooLarge: false });
    expect(b.toJpeg.mock.calls.map((c) => c[2])).toEqual([0.8, 0.6, 0.4]);

    // 2MB 이하면 처음 품질 그대로
    const c = sizedPicker({ 0.8: CHAT_IMAGE.maxBytes });
    await expect(c.pick()).resolves.toEqual({ uri: 'file:///q0.8.jpg', tooLarge: false });
    expect(c.toJpeg).toHaveBeenCalledTimes(1);
  });

  it('CHAT-R5: 가장 낮은 품질로도 2MB를 넘으면 올리지 않고 실패로 둠', async () => {
    const over = CHAT_IMAGE.maxBytes + 1;
    const { pick, toJpeg } = sizedPicker({ 0.8: over, 0.6: over, 0.4: over });
    await expect(pick()).resolves.toEqual({ uri: 'file:///q0.4.jpg', tooLarge: true });
    expect(toJpeg).toHaveBeenCalledTimes(3);
  });
});
