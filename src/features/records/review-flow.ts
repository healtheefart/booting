import { normalizeRecordMemo, RECORD_MEMO_MAX_LENGTH } from './build-job';
import { recordStrings } from './strings';

// 촬영 모달의 단계(REC-R4·R18): 카메라 → 한 화면(영상·메모·입력 폼·다시 찍기·저장).
// 화면(app/(modals)/record)은 이 상태를 useReducer로 들고, 파일 지우기·저장 같은 부수 효과만 맡는다.

export type ReviewClip = { uri: string; durationMs: number; capturedAt: Date };

export type FlowState =
  | { step: 'camera'; clip: null; memo: null; memoOpen: false }
  | { step: 'review'; clip: ReviewClip; memo: string | null; memoOpen: boolean };

export type FlowAction =
  | { type: 'captured'; clip: ReviewClip }
  | { type: 'retake' }
  | { type: 'openMemo' }
  | { type: 'cancelMemo' }
  | { type: 'saveMemo'; memo: string };

export const initialFlow: FlowState = { step: 'camera', clip: null, memo: null, memoOpen: false };

export function flowReducer(state: FlowState, action: FlowAction): FlowState {
  switch (action.type) {
    case 'captured':
      return { step: 'review', clip: action.clip, memo: null, memoOpen: false };
    case 'retake':
      // 메모는 그 영상에 붙은 글이라 영상과 함께 버린다.
      return initialFlow;
    case 'openMemo':
      return state.step === 'review' ? { ...state, memoOpen: true } : state;
    case 'cancelMemo':
      return state.step === 'review' ? { ...state, memoOpen: false } : state;
    case 'saveMemo':
      return state.step === 'review' ? { ...state, memo: normalizeRecordMemo(action.memo), memoOpen: false } : state;
  }
}

/** 찍은 영상이 있고 아직 저장하지 않았으면 닫기·뒤로 가기 전에 새로 찍을지 묻는다(#207 P-5). */
export function needsLeaveConfirm(state: FlowState, saved: boolean): boolean {
  return state.step === 'review' && !saved;
}

/** 메모 글자 수. DB(char_length)처럼 코드 포인트로 센다(이모지 하나 = 1자). */
export function memoLength(text: string): number {
  return Array.from(text).length;
}

/** 입력 창에서 40자(코드 포인트)를 넘는 부분을 잘라 낸다. 이모지(서로게이트 쌍)를 반으로 자르지 않는다. */
export function limitMemoInput(text: string): string {
  const chars = Array.from(text);
  return chars.length > RECORD_MEMO_MAX_LENGTH ? chars.slice(0, RECORD_MEMO_MAX_LENGTH).join('') : text;
}

type AlertButton = { text: string; style?: 'cancel' | 'destructive' | 'default'; onPress?: () => void };

/**
 * "이 영상은 말고 새로 찍을까요?"를 묻는다(REC-R4, #207 P-5). 앱의 다른 확인과 같이 Alert.alert를 쓴다.
 * [새로 찍기]는 찍은 영상 파일(옮긴 파일 포함)을 지우고 카메라로, [취소]는 그대로 둔다.
 */
export function askRetake(
  deps: {
    alert: (title: string, message: string | undefined, buttons: AlertButton[]) => void;
    deleteFile: (uri: string) => Promise<void>;
    toCamera: () => void;
  },
  uris: (string | null)[],
): void {
  const s = recordStrings.preview;
  deps.alert(s.leaveTitle, undefined, [
    { text: s.leaveCancel, style: 'cancel' },
    {
      text: s.leaveRetake,
      style: 'destructive',
      onPress: () => {
        for (const uri of uris) if (uri !== null) void deps.deleteFile(uri).catch(() => undefined);
        deps.toCamera();
      },
    },
  ]);
}
