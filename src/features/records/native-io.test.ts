import { files, resetFakeFs } from './file-system.test-utils';
import { QUEUE_DIR_URI } from './file-job-storage';
import { createNativeIO, deleteLocalFile, toFileUri } from './native-io';

jest.mock('expo-file-system', () => jest.requireActual('./file-system.test-utils').fakeModule);
const mockGetThumbnail = jest.fn();
jest.mock('expo-video-thumbnails', () => ({ getThumbnailAsync: (...a: unknown[]) => mockGetThumbnail(...a) }));

beforeEach(() => {
  resetFakeFs();
  mockGetThumbnail.mockReset();
});

describe('toFileUri', () => {
  it('REC-R6: 경로에는 file://을 붙이고, 이미 uri이면 그대로 둔다', () => {
    expect(toFileUri('/data/a.mp4')).toBe('file:///data/a.mp4');
    expect(toFileUri('file:///data/a.mp4')).toBe('file:///data/a.mp4');
  });
});

describe('deleteLocalFile', () => {
  it('REC-R6: 기기 파일을 지우고, 이미 없으면 조용히 넘어간다', async () => {
    files.set('file:///docs/x.mp4', 'v');
    await deleteLocalFile('file:///docs/x.mp4');
    expect(files.has('file:///docs/x.mp4')).toBe(false);
    await expect(deleteLocalFile('file:///docs/x.mp4')).resolves.toBeUndefined();
  });
});

describe('createNativeIO', () => {
  it('REC-R6: 파일 내용을 ArrayBuffer로 읽는다', async () => {
    files.set('file:///docs/y.jpg', 'abc');
    const buf = await createNativeIO().readBytes('file:///docs/y.jpg');
    expect(new TextDecoder().decode(buf)).toBe('abc');
  });

  it('REC-R6: 썸네일은 기기에서 만들어 영상 옆(앱 문서 폴더)에 두고 uri를 돌려준다', async () => {
    const video = `${QUEUE_DIR_URI}/id-1.mp4`;
    files.set(video, 'v');
    files.set('file:///cache/thumb.jpg', 'T');
    mockGetThumbnail.mockResolvedValue({ uri: 'file:///cache/thumb.jpg', width: 720, height: 1280 });
    const uri = await createNativeIO().makeThumbnail(video);
    expect(uri).toBe(`${QUEUE_DIR_URI}/id-1.jpg`);
    expect(files.get(uri)).toBe('T');
    expect(mockGetThumbnail).toHaveBeenCalledWith(video, { time: 500, quality: 0.7 });
  });

  it('REC-R6: 썸네일을 만들지 못하면 오류를 던진다(대기열이 다시 시도)', async () => {
    mockGetThumbnail.mockRejectedValue(new Error('decode'));
    await expect(createNativeIO().makeThumbnail('file:///docs/z.mp4')).rejects.toThrow('decode');
  });
});
