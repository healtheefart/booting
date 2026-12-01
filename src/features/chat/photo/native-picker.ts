import { File } from 'expo-file-system';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { createChatPhotoPicker } from '../image';

// 채팅 사진 고르기 연결부(CHAT-R5). 판단은 image.ts에 있다.
// 갤러리 선택은 이 폴더(src/features/chat/photo/)에서만 쓴다(risk-scan GALLERY_ALLOW).
// 영상 기록의 갤러리 금지(core-beliefs 3)와 별개로, 채팅 사진은 스펙이 정한 사진 선택이다. 사진만, 1장만 고른다.

/** 앨범에서 사진 1장을 골라 긴 변 1600px 이하 JPEG(2MB 이하가 되게 품질 조정)로 만든다. 취소하면 null */
export const pickChatPhoto = createChatPhotoPicker({
  launch: () =>
    ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: false, quality: 1 }),
  // resize에는 긴 변 하나만 온다. 다른 변은 manipulator가 원본 비율대로 정한다.
  toJpeg: async (uri, resize, quality) =>
    (
      await ImageManipulator.manipulateAsync(uri, resize ? [{ resize }] : [], {
        compress: quality,
        format: ImageManipulator.SaveFormat.JPEG,
      })
    ).uri,
  sizeOf: async (uri) => new File(uri).size,
});
