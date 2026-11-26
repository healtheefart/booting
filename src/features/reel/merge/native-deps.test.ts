import type { SupabaseClient } from '@supabase/supabase-js';

import { createNativeMergeDeps } from './native-deps';

// ─── 네이티브 모듈 대용품 ─────────────────────────────────────────────
const mockDownload = jest.fn();
const mockDirs = new Set<string>();
const mockDirDelete = jest.fn();
jest.mock('expo-file-system', () => {
  class File {
    uri: string;
    constructor(uri: string) {
      this.uri = uri;
    }
    static downloadFileAsync = (...a: unknown[]) => mockDownload(...a);
  }
  class Directory {
    uri: string;
    constructor(uri: string) {
      this.uri = uri;
    }
    get exists() {
      return mockDirs.has(this.uri);
    }
    create() {
      mockDirs.add(this.uri);
    }
    delete() {
      mockDirDelete(this.uri);
      if (!mockDirs.delete(this.uri)) throw new Error(`no such dir: ${this.uri}`);
    }
  }
  return { File, Directory, Paths: { cache: new Directory('file:///cache') } };
});

const mockRequestPermissions = jest.fn();
const mockAssetCreate = jest.fn();
jest.mock('expo-media-library', () => ({
  requestPermissionsAsync: (...a: unknown[]) => mockRequestPermissions(...a),
  Asset: { create: (...a: unknown[]) => mockAssetCreate(...a) },
}));

const mockShare = jest.fn();
jest.mock('expo-sharing', () => ({ shareAsync: (...a: unknown[]) => mockShare(...a) }));

jest.mock('expo-crypto', () => ({ randomUUID: () => 'uuid-1' }));

const mockMerge = jest.fn();
const mockCancel = jest.fn();
const mockRemove = jest.fn();
let mockProgressListener: ((e: { progress: number }) => void) | null = null;
jest.mock('@/modules/clip-merger', () => ({
  merge: (...a: unknown[]) => mockMerge(...a),
  cancel: () => mockCancel(),
  addProgressListener: (l: (e: { progress: number }) => void) => {
    mockProgressListener = l;
    return { remove: () => mockRemove() };
  },
}));

// ─── Supabase 대용품 ─────────────────────────────────────────────────
const rpc = jest.fn();
const createSignedUrls = jest.fn();
const storageFrom = jest.fn(() => ({ createSignedUrls }));
const client = { rpc, storage: { from: storageFrom } } as unknown as SupabaseClient;

const ME = 'me-uid';
const makeDeps = () => createNativeMergeDeps({ client, getUserId: () => ME });

const URL_403 = 'https://x.supabase.co/storage/v1/object/sign/records/a.mp4?token=SECRET';

beforeEach(() => {
  jest.clearAllMocks();
  mockDirs.clear();
  mockProgressListener = null;
});

describe('media', () => {
  it('REEL-R6: 저장 권한은 쓰기 전용(writeOnly)으로 요청', async () => {
    mockRequestPermissions.mockResolvedValue({ status: 'granted', granted: true });
    await expect(makeDeps().media.requestSavePermission()).resolves.toBe(true);
    expect(mockRequestPermissions).toHaveBeenCalledWith(true, ['video']);
  });

  it('REEL-R6: 권한을 거부하면 false', async () => {
    mockRequestPermissions.mockResolvedValue({ status: 'denied', granted: false });
    await expect(makeDeps().media.requestSavePermission()).resolves.toBe(false);
  });

  it('REEL-R6: 저장은 Asset.create로 사진 앱에 넣는다', async () => {
    mockAssetCreate.mockResolvedValue({ id: 'a1' });
    await makeDeps().media.save('file:///cache/merge/j/out.mp4');
    expect(mockAssetCreate).toHaveBeenCalledWith('file:///cache/merge/j/out.mp4');
  });

  it('MY-R5: 공유는 shareAsync에 mp4 형식으로 넘긴다', async () => {
    mockShare.mockResolvedValue(undefined);
    await makeDeps().share('file:///cache/merge/j/out.mp4');
    expect(mockShare).toHaveBeenCalledWith('file:///cache/merge/j/out.mp4', {
      mimeType: 'video/mp4',
      UTI: 'public.mpeg-4',
    });
  });
});

describe('download', () => {
  it('REEL-R13: 받은 파일은 대상 경로에 덮어쓰며 취소 신호를 넘긴다', async () => {
    mockDownload.mockResolvedValue({ uri: 'file:///cache/merge/j/clip_1.mp4' });
    const signal = new AbortController().signal;
    await makeDeps().download('https://u', 'file:///cache/merge/j/clip_1.mp4', signal);
    const [url, dest, opts] = mockDownload.mock.calls[0] as [string, { uri: string }, unknown];
    expect(url).toBe('https://u');
    expect(dest.uri).toBe('file:///cache/merge/j/clip_1.mp4');
    expect(opts).toEqual({ idempotent: true, signal });
  });

  it.each([
    ['iOS', 'Unable to download a file: response has status 403'],
    ['Android', `Unable to download ${URL_403}: response has status: 403`],
  ])('REEL-R13: HTTP 403(%s)은 status 403 오류로 거부하고 메시지에 URL이 없다', async (_os, message) => {
    mockDownload.mockRejectedValue(new Error(message));
    const err = await makeDeps()
      .download(URL_403, 'file:///cache/merge/j/clip_1.mp4', new AbortController().signal)
      .catch((e: unknown) => e);
    expect((err as { status?: unknown }).status).toBe(403);
    expect(String((err as Error).message)).not.toContain('https://');
    expect(String((err as Error).message)).not.toContain('SECRET');
  });

  it('REEL-R8: 그 밖의 내려받기 실패는 status 없이 거부하고 메시지에 URL이 없다', async () => {
    mockDownload.mockRejectedValue(new Error(`network lost while fetching ${URL_403}`));
    const err = await makeDeps()
      .download(URL_403, 'file:///cache/merge/j/clip_1.mp4', new AbortController().signal)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as { status?: unknown }).status).toBeUndefined();
    expect((err as Error).message).not.toContain('SECRET');
    expect((err as Error).message).not.toContain('https://');
  });

  it('MY-R6: 취소로 멈춘 내려받기는 status 없는 AbortError이고 메시지에 URL이 없다', async () => {
    const controller = new AbortController();
    mockDownload.mockImplementation(async () => {
      controller.abort();
      throw new Error(`aborted ${URL_403} response has status: 403`);
    });
    const err = await makeDeps()
      .download(URL_403, 'file:///d', controller.signal)
      .catch((e: unknown) => e);
    expect((err as Error).name).toBe('AbortError');
    expect((err as { status?: unknown }).status).toBeUndefined();
    expect((err as Error).message).not.toContain('SECRET');
  });

  it('REEL-R8: Error가 아닌 값으로 거부돼도 URL 없는 오류로 바꾼다', async () => {
    mockDownload.mockRejectedValue(URL_403);
    const err = await makeDeps()
      .download(URL_403, 'file:///d', new AbortController().signal)
      .catch((e: unknown) => e);
    expect((err as Error).message).toBe('download_failed');
  });

  it('REEL-R13: 403이 아닌 HTTP 오류는 그 상태 번호를 담는다', async () => {
    mockDownload.mockRejectedValue(new Error(`${URL_403}: response has status: 500`));
    const err = await makeDeps()
      .download(URL_403, 'file:///d', new AbortController().signal)
      .catch((e: unknown) => e);
    expect((err as { status?: unknown }).status).toBe(500);
    expect((err as Error).message).not.toContain('SECRET');
  });
});

describe('signUrls', () => {
  it('REEL-R13: records 버킷에서 3600초 서명 URL을 받는다', async () => {
    createSignedUrls.mockResolvedValue({ data: [{ path: 'a.mp4', signedUrl: 'https://s/a' }], error: null });
    await expect(makeDeps().signUrls(['a.mp4'])).resolves.toEqual({ 'a.mp4': 'https://s/a' });
    expect(storageFrom).toHaveBeenCalledWith('records');
    expect(createSignedUrls).toHaveBeenCalledWith(['a.mp4'], 3600);
  });
});

describe('listClips', () => {
  const dayRows = [
    { record_id: 'r1', challenge_id: 'c1', captured_at: '2026-11-20T01:00:00Z', video_path: 'g/c1/r1.mp4', title: 't' },
    { record_id: 'r2', challenge_id: 'c2', captured_at: '2026-11-20T02:00:00Z', video_path: null, title: 't' },
    { record_id: 'r3', challenge_id: 'c1', captured_at: '2026-11-20T03:00:00Z', video_path: 'g/c1/r3.mp4', title: 't' },
  ];

  it('MY-R5: 날짜 전체는 my_day_clips로 그날 내 클립을 모두 받는다', async () => {
    rpc.mockResolvedValue({ data: dayRows, error: null });
    const clips = await makeDeps().listClips({ kind: 'day', dayKey: '2026-11-20', intent: 'ask' });
    expect(rpc).toHaveBeenCalledWith('my_day_clips', { p_day: '2026-11-20' });
    expect(clips).toEqual([
      { recordId: 'r1', videoPath: 'g/c1/r1.mp4', capturedAt: '2026-11-20T01:00:00Z' },
      { recordId: 'r2', videoPath: null, capturedAt: '2026-11-20T02:00:00Z' },
      { recordId: 'r3', videoPath: 'g/c1/r3.mp4', capturedAt: '2026-11-20T03:00:00Z' },
    ]);
  });

  it('MY-R5: 내 하루 영상은 my_day_clips에서 그 챌린지만 고른다(나간 그룹 포함)', async () => {
    rpc.mockResolvedValue({ data: dayRows, error: null });
    const clips = await makeDeps().listClips({
      kind: 'reel',
      challengeId: 'c1',
      userId: ME,
      dayKey: '2026-11-20',
      title: 't',
      intent: 'save',
    });
    expect(rpc).toHaveBeenCalledWith('my_day_clips', { p_day: '2026-11-20' });
    expect(clips.map((c) => c.recordId)).toEqual(['r1', 'r3']);
  });

  it('REEL-R5: 다른 사람의 하루 영상은 day_reel로 받고 만료된 클립은 videoPath null', async () => {
    rpc.mockResolvedValue({
      data: [
        { record_id: 'x1', video_path: 'g/c1/x1.mp4', captured_at: '2026-11-20T01:00:00Z', video_expired: false },
        { record_id: 'x2', video_path: null, captured_at: '2026-11-20T02:00:00Z', video_expired: true },
      ],
      error: null,
    });
    const clips = await makeDeps().listClips({
      kind: 'reel',
      challengeId: 'c1',
      userId: 'other',
      dayKey: '2026-11-20',
      title: 't',
      intent: 'share',
    });
    expect(rpc).toHaveBeenCalledWith('day_reel', { p_challenge_id: 'c1', p_user_id: 'other', p_day_key: '2026-11-20' });
    expect(clips).toEqual([
      { recordId: 'x1', videoPath: 'g/c1/x1.mp4', capturedAt: '2026-11-20T01:00:00Z' },
      { recordId: 'x2', videoPath: null, capturedAt: '2026-11-20T02:00:00Z' },
    ]);
  });

  it('REEL-R8: RPC 오류는 던진다', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'boom' } });
    await expect(makeDeps().listClips({ kind: 'day', dayKey: '2026-11-20', intent: 'ask' })).rejects.toThrow();
  });

  it('REEL-R8: 모양이 틀린 응답은 던진다', async () => {
    rpc.mockResolvedValue({ data: [{ record_id: 1 }], error: null });
    await expect(makeDeps().listClips({ kind: 'day', dayKey: '2026-11-20', intent: 'ask' })).rejects.toThrow();
  });
});

describe('merger', () => {
  it('REEL-R5: 합치기 진행률을 넘기고 끝나면 구독을 지운다', async () => {
    mockMerge.mockImplementation(async () => {
      mockProgressListener?.({ progress: 0.5 });
      return { uri: 'file:///cache/merge/j/out.mp4' };
    });
    const onProgress = jest.fn();
    const opts = { width: 720, height: 1280, outputDir: 'file:///cache/merge/j/', outputName: 'out.mp4' } as const;
    await expect(makeDeps().merger.merge(['file:///a.mp4'], opts, onProgress)).resolves.toEqual({
      uri: 'file:///cache/merge/j/out.mp4',
    });
    expect(mockMerge).toHaveBeenCalledWith(['file:///a.mp4'], opts);
    expect(onProgress).toHaveBeenCalledWith(0.5);
    expect(mockRemove).toHaveBeenCalledTimes(1);
  });

  it('REEL-R8: 합치기가 실패해도 구독을 지우고 거부 코드를 그대로 넘긴다', async () => {
    mockMerge.mockRejectedValue(Object.assign(new Error('x'), { code: 'E_NO_SPACE' }));
    const err = await makeDeps()
      .merger.merge([], { width: 720, height: 1280, outputDir: 'd/', outputName: 'o.mp4' }, jest.fn())
      .catch((e: unknown) => e);
    expect((err as { code?: string }).code).toBe('E_NO_SPACE');
    expect(mockRemove).toHaveBeenCalledTimes(1);
  });

  it('MY-R6: 취소는 네이티브 cancel을 부른다', () => {
    makeDeps().merger.cancel();
    expect(mockCancel).toHaveBeenCalledTimes(1);
  });

  const OPTS = { width: 720, height: 1280, outputDir: 'd/', outputName: 'o.mp4' } as const;

  it('MY-R6: 합치기 시작 전에 온 취소는 첫 진행률 때 다시 보냄(한 번만)', async () => {
    let finish: (v: { uri: string }) => void = () => {};
    mockMerge.mockImplementation(() => new Promise((r) => (finish = r)));
    const { merger } = makeDeps();
    const p = merger.merge([], OPTS, jest.fn());
    merger.cancel();
    expect(mockCancel).toHaveBeenCalledTimes(1);
    mockProgressListener?.({ progress: 0.1 });
    expect(mockCancel).toHaveBeenCalledTimes(2);
    mockProgressListener?.({ progress: 0.2 });
    expect(mockCancel).toHaveBeenCalledTimes(2);
    finish({ uri: 'u' });
    await p;
  });

  it('MY-R6: 취소하지 않았으면 진행률이 와도 cancel을 다시 보내지 않음', async () => {
    mockMerge.mockImplementation(async () => {
      mockProgressListener?.({ progress: 0.1 });
      return { uri: 'u' };
    });
    await makeDeps().merger.merge([], OPTS, jest.fn());
    expect(mockCancel).not.toHaveBeenCalled();
  });

  it('MY-R6: 새 합치기를 시작하면 이전 취소 표시를 지운다', async () => {
    mockMerge.mockImplementation(async () => {
      mockProgressListener?.({ progress: 0.1 });
      return { uri: 'u' };
    });
    const { merger } = makeDeps();
    merger.cancel();
    mockCancel.mockClear();
    await merger.merge([], OPTS, jest.fn());
    expect(mockCancel).not.toHaveBeenCalled();
  });
});

describe('fs·newId', () => {
  it('REEL-R12: cacheDir은 캐시 폴더 uri이고 /로 끝난다', () => {
    expect(makeDeps().fs.cacheDir).toBe('file:///cache/');
  });

  it('REEL-R12: makeDir은 폴더를 만들고 deleteDir은 지운다', async () => {
    const { fs } = makeDeps();
    await fs.makeDir('file:///cache/merge/j/');
    expect(mockDirs.has('file:///cache/merge/j/')).toBe(true);
    await fs.deleteDir('file:///cache/merge/j/');
    expect(mockDirs.has('file:///cache/merge/j/')).toBe(false);
  });

  it('REEL-R12: deleteDir은 폴더가 없어도 던지지 않는다', async () => {
    await expect(makeDeps().fs.deleteDir('file:///cache/merge/')).resolves.toBeUndefined();
    expect(mockDirDelete).not.toHaveBeenCalled();
  });

  it('REEL-R12: newId는 randomUUID', () => {
    expect(makeDeps().newId()).toBe('uuid-1');
  });
});
