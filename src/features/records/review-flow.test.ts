import {
  askRetake,
  flowReducer,
  initialFlow,
  limitMemoInput,
  memoLength,
  needsLeaveConfirm,
  type FlowState,
} from './review-flow';
import { RECORD_MEMO_MAX_LENGTH } from './build-job';
import { recordStrings } from './strings';

const clip = { uri: 'file:///clip.mp4', durationMs: 3000, capturedAt: new Date('2026-12-02T01:00:00Z') };
const review = (over: Partial<Extract<FlowState, { step: 'review' }>> = {}): FlowState => ({
  step: 'review',
  clip,
  memo: null,
  memoOpen: false,
  ...over,
});

describe('촬영 흐름 상태(REC-R4·R18)', () => {
  it('REC-R4: 처음은 카메라 단계, 찍으면 한 화면(review)으로 간다', () => {
    expect(initialFlow).toEqual({ step: 'camera', clip: null, memo: null, memoOpen: false });
    expect(flowReducer(initialFlow, { type: 'captured', clip })).toEqual(review());
  });

  it('REC-R4: 새로 찍기는 영상·메모를 버리고 카메라로 돌아간다', () => {
    expect(flowReducer(review({ memo: '좋아요', memoOpen: true }), { type: 'retake' })).toEqual(initialFlow);
  });

  it('REC-R18: 메모 창 열기·닫기·저장(앞뒤 공백 지움, 비면 없음)', () => {
    const opened = flowReducer(review({ memo: '전' }), { type: 'openMemo' });
    expect(opened).toEqual(review({ memo: '전', memoOpen: true }));
    expect(flowReducer(opened, { type: 'cancelMemo' })).toEqual(review({ memo: '전' }));
    expect(flowReducer(opened, { type: 'saveMemo', memo: '  오늘도 했다  ' })).toEqual(review({ memo: '오늘도 했다' }));
    expect(flowReducer(opened, { type: 'saveMemo', memo: '   ' })).toEqual(review({ memo: null }));
  });

  it('REC-R18: 카메라 단계에서는 메모 동작을 무시한다', () => {
    expect(flowReducer(initialFlow, { type: 'openMemo' })).toBe(initialFlow);
    expect(flowReducer(initialFlow, { type: 'saveMemo', memo: '가' })).toBe(initialFlow);
    expect(flowReducer(initialFlow, { type: 'cancelMemo' })).toBe(initialFlow);
  });

  it('REC-R4: 찍은 영상이 있고 아직 저장하지 않았을 때만 나가기 전에 묻는다', () => {
    expect(needsLeaveConfirm(initialFlow, false)).toBe(false);
    expect(needsLeaveConfirm(review(), false)).toBe(true);
    expect(needsLeaveConfirm(review(), true)).toBe(false);
  });
});

describe('메모 글자 수(REC-R18)', () => {
  it('REC-R18: 글자 수는 코드 포인트로 센다(이모지 하나 = 1자)', () => {
    expect(memoLength('')).toBe(0);
    expect(memoLength('가나다')).toBe(3);
    expect(memoLength('😀😀')).toBe(2);
  });

  it('REC-R18: 40자를 넘는 입력은 앞 40자만 남긴다(이모지를 반으로 자르지 않음)', () => {
    expect(RECORD_MEMO_MAX_LENGTH).toBe(40);
    expect(limitMemoInput('가'.repeat(41))).toBe('가'.repeat(40));
    expect(limitMemoInput('가'.repeat(40))).toBe('가'.repeat(40));
    const emoji = limitMemoInput('😀'.repeat(45));
    expect(Array.from(emoji)).toHaveLength(40);
    expect(emoji).toBe('😀'.repeat(40));
    expect(limitMemoInput('짧은 메모')).toBe('짧은 메모');
  });
});

describe('새로 찍기 확인(REC-R4, #207 P-5)', () => {
  type Button = { text: string; style?: string; onPress?: () => void };
  const setup = () => {
    const alert = jest.fn();
    const deleteFile = jest.fn().mockResolvedValue(undefined);
    const toCamera = jest.fn();
    askRetake({ alert, deleteFile, toCamera }, ['file:///clip.mp4', null, 'file:///moved.mp4']);
    const [title, body, buttons] = alert.mock.calls[0] as [string, string | undefined, Button[]];
    return { title, body, buttons, deleteFile, toCamera };
  };

  it('REC-R4: 결정 문장 그대로 묻고 [취소]·[새로 찍기]를 보여 준다', () => {
    const { title, body, buttons } = setup();
    expect(title).toBe('이 영상은 말고 새로 찍을까요?');
    expect(title).toBe(recordStrings.preview.leaveTitle);
    expect(body).toBeUndefined();
    expect(buttons.map((b) => [b.text, b.style])).toEqual([
      ['취소', 'cancel'],
      ['새로 찍기', 'destructive'],
    ]);
  });

  it('REC-R4: 새로 찍기를 고르면 영상 파일을 지우고 카메라로, 취소면 아무것도 하지 않는다', () => {
    const { buttons, deleteFile, toCamera } = setup();
    buttons[0]?.onPress?.();
    expect(deleteFile).not.toHaveBeenCalled();
    expect(toCamera).not.toHaveBeenCalled();
    buttons[1]?.onPress?.();
    expect(deleteFile.mock.calls).toEqual([['file:///clip.mp4'], ['file:///moved.mp4']]);
    expect(toCamera).toHaveBeenCalledTimes(1);
  });

  it('REC-R4: 파일 지우기가 실패해도 카메라로 간다', async () => {
    const alert = jest.fn();
    const deleteFile = jest.fn().mockRejectedValue(new Error('x'));
    const toCamera = jest.fn();
    askRetake({ alert, deleteFile, toCamera }, ['file:///clip.mp4']);
    (alert.mock.calls[0]?.[2] as Button[])[1]?.onPress?.();
    await Promise.resolve();
    expect(toCamera).toHaveBeenCalledTimes(1);
  });
});
