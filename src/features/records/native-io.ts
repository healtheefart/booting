import { File } from 'expo-file-system';
import { getThumbnailAsync } from 'expo-video-thumbnails';
import { toFileUri } from './file-job-storage';
import type { UploaderIO } from './uploader';

// 기기 파일 입출력(읽기·삭제·썸네일). 서버는 영상을 처리하지 않는다(core-beliefs 8).
export { toFileUri };

/** 이미 없으면 조용히 넘어간다. */
export async function deleteLocalFile(uri: string): Promise<void> {
  const file = new File(toFileUri(uri));
  if (file.exists) file.delete();
}

export function createNativeIO(): UploaderIO {
  return {
    readBytes: (uri) => new File(toFileUri(uri)).arrayBuffer(),

    async makeThumbnail(videoUri) {
      // 영상 0.5초 지점. 만든 JPEG는 캐시 폴더에 생기므로 영상 옆(앱 문서 폴더)으로 옮겨 시스템이 지우지 못하게 한다.
      const made = await getThumbnailAsync(videoUri, { time: 500, quality: 0.7 });
      const dest = videoUri.replace(/\.mp4$/, '.jpg');
      await new File(made.uri).move(new File(dest), { overwrite: true });
      return dest;
    },
  };
}
