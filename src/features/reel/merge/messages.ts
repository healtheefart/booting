import type { MergeErrorCode } from './types';

const MESSAGES: Record<MergeErrorCode, string> = {
  no_clips: '합칠 수 있는 영상이 없어요',
  download_failed: '영상을 내려받지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요.',
  merge_failed: '영상을 합치지 못했어요. 잠시 뒤에 다시 해 주세요.',
  no_space: '저장 공간이 부족해요. 공간을 비우고 잠시 뒤에 다시 해 주세요.',
  permission_denied: '사진 저장 권한이 꺼져 있어요. 설정에서 켜 주세요',
  unknown: '잠시 뒤에 다시 해 주세요.',
};

export const mergeErrorMessage = (code: MergeErrorCode): string => MESSAGES[code];

/** 보관 기간이 지나 빼고 합친 클립 수 안내(MY-R5, REEL-R11). 내 기록 화면도 같은 문구를 쓴다. */
export const skippedNotice = (n: number): string => `보관 기간이 지난 영상 ${n}개는 빼고 합쳤어요`;
