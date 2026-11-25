import type { MergeErrorCode } from './types';

const MESSAGES: Record<MergeErrorCode, string> = {
  no_clips: '합칠 수 있는 영상이 없어요',
  download_failed: '영상을 내려받지 못했어요. 인터넷 연결을 확인한 뒤 다시 시도해 주세요',
  merge_failed: '영상을 합치지 못했어요. 다시 시도해 주세요',
  no_space: '저장 공간이 부족해요. 공간을 비운 뒤 다시 시도해 주세요',
  permission_denied: '사진 저장 권한이 꺼져 있어요. 설정에서 켜 주세요',
  unknown: '잠시 후 다시 시도해 주세요',
};

export const mergeErrorMessage = (code: MergeErrorCode): string => MESSAGES[code];
