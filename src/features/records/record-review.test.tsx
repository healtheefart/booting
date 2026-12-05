import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { Controller } from 'react-hook-form';
import { Modal, Pressable, StyleSheet } from 'react-native';
import { VideoView } from 'expo-video';

import { ClipCaption } from '@/components/clip-caption';
import { AppButton, AppText, AppTextInput } from '@/components/ui';
import type { ChallengeField } from '@/src/features/challenges';
import { captionParts, fitRect, type CaptionParts } from '@/src/features/reel';
import { touch } from '@/src/lib/theme';

import { MemoEditor } from './memo-editor';
import { addAmount, isAmountField } from './amount-quick';
import { AmountQuickInput, FieldInput, RecordForm } from './record-form';
import { RecordPreview } from './record-preview';
import { RecordReview } from './record-review';
import { askRetake, flowReducer, initialFlow, needsLeaveConfirm } from './review-flow';
import { recordStrings } from './strings';

// 렌더러 없이 컴포넌트 함수를 직접 불러 요소 트리만 본다(ChallengeCard.test.tsx와 같은 방식).
// 훅은 렌더 밖에서도 부를 수 있게 바꾸고, useState의 setter는 마지막 것을 잡아 둔다.
const setters: jest.Mock[] = [];
jest.mock('react', () => {
  const actual = jest.requireActual<typeof import('react')>('react');
  return {
    ...actual,
    useState: (init: unknown) => {
      const set = jest.fn();
      setters.push(set);
      return [typeof init === 'function' ? (init as () => unknown)() : init, set];
    },
    useEffect: () => undefined,
    useMemo: (f: () => unknown) => f(),
  };
});
// watch()는 테스트가 정한 지금 값(mockValues)을 돌려준다.
let mockValues: Record<string, unknown> = {};
jest.mock('react-hook-form', () => ({
  ...jest.requireActual('react-hook-form'),
  useForm: () => ({
    control: {},
    handleSubmit: (fn: (v: unknown) => void) => () => fn({}),
    watch: () => mockValues,
  }),
}));
jest.mock('expo-video', () => ({ useVideoPlayer: jest.fn(() => ({})), VideoView: jest.fn(() => null) }));

type El = ReactElement<Record<string, unknown> & { children?: ReactNode }>;

function findAll(node: ReactNode, match: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) {
    for (const child of node) findAll(child, match, out);
    return out;
  }
  if (!isValidElement<Record<string, unknown> & { children?: ReactNode }>(node)) return out;
  const el = node as El;
  if (match(el)) out.push(el);
  // 머리말·영상 같은 슬롯(top)도 트리 안으로 본다. 값을 받는 함수면 지금 값으로 그린다.
  const top = el.props.top as ReactNode | ((values: Record<string, unknown>) => ReactNode);
  findAll(typeof top === 'function' ? top(mockValues) : top, match, out);
  findAll(el.props.children, match, out);
  return out;
}

const textOf = (node: ReactNode): string => {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return '';
};

const buttons = (tree: ReactNode) =>
  findAll(tree, (el) => el.type === AppButton).map((el) => el.props as { label: string; onPress: () => void });

const field = (key: string, sort_order: number, over: Partial<ChallengeField> = {}): ChallengeField => ({
  key,
  label: key,
  kind: 'number',
  unit: null,
  options: null,
  required: false,
  sort_order,
  ...over,
});

const noop = () => undefined;
const formProps = (fields: ChallengeField[]) => ({
  fields,
  saving: false,
  error: null,
  onSubmit: noop,
  onRetake: noop,
});
const clip = { uri: 'file:///clip.mp4', durationMs: 3000, capturedAt: new Date('2026-12-02T01:00:00Z') };
const caption: CaptionParts = { time: '10:00', memo: null, valuesLine: null, topText: null };

const reviewProps = (over: Partial<Parameters<typeof RecordReview>[0]> = {}) => ({
  ...formProps([field('거리', 0, { unit: 'km' }), field('기분', 1, { kind: 'select', options: ['좋음'] })]),
  uri: clip.uri,
  capturedAt: clip.capturedAt.toISOString(),
  memo: null,
  memoOpen: false,
  onClose: noop,
  onOpenMemo: noop,
  onSaveMemo: noop,
  onCancelMemo: noop,
  ...over,
});

beforeEach(() => {
  setters.length = 0;
  mockValues = {};
});

describe('한 화면 미리보기(REC-R4·R5·R18)', () => {
  it('REC-R4: 녹화가 끝나면 영상과 폼, 다시 찍기·저장을 한 화면에 보여 줌', () => {
    const state = flowReducer(initialFlow, { type: 'captured', clip });
    expect(state.step).toBe('review');

    const onClose = jest.fn();
    const tree = RecordReview(reviewProps({ onClose }));
    // 위쪽: 머리말(제목·닫기)과 반복 재생하는 영상
    const header = findAll(tree, (el) => el.type === AppText && el.props.accessibilityRole === 'header');
    expect(header.map((h) => textOf(h.props.children))).toEqual([recordStrings.form.title]);
    const close = findAll(tree, (el) => el.type === AppButton && el.props.icon === 'close');
    expect(close).toHaveLength(1);
    expect(close[0]?.props).toMatchObject({ variant: 'ghost', label: recordStrings.common.close });
    (close[0]?.props.onPress as () => void)();
    expect(onClose).toHaveBeenCalledTimes(1);
    const preview = findAll(tree, (el) => el.type === RecordPreview);
    expect(preview[0]?.props).toMatchObject({ uri: clip.uri, memo: null });
    // 아래쪽: 같은 화면의 입력 폼
    const form = findAll(tree, (el) => el.type === RecordForm);
    expect(form).toHaveLength(1);

    const formTree = RecordForm(form[0]?.props as Parameters<typeof RecordForm>[0]);
    // 영상이 폼보다 위에 온다(같은 스크롤 안)
    expect(findAll(formTree, (el) => el.type === RecordPreview)).toHaveLength(1);
    // 항목은 sort_order 순서로
    expect(findAll(formTree, (el) => el.type === Controller).map((c) => c.props.name)).toEqual(['거리', '기분']);
    // 위의 닫기와 아래의 다시 찍기·저장(이전·다음 버튼은 없다)
    expect(buttons(formTree).map((b) => b.label)).toEqual([
      recordStrings.common.close,
      recordStrings.preview.retake,
      recordStrings.form.save,
    ]);

    const video = findAll(
      RecordPreview({ uri: clip.uri, memo: null, caption, onPress: noop }),
      (el) => el.type === VideoView,
    );
    expect(video).toHaveLength(1);
    expect(video[0]?.props.nativeControls).toBe(false);
  });

  it('REC-R19: 지난 입력값으로 미리 채운 값을 한 화면의 폼 처음 값으로 넘김', () => {
    const tree = RecordReview(reviewProps({ initialValues: { 기분: '좋음' } }));
    const form = findAll(tree, (el) => el.type === RecordForm);
    expect(form[0]?.props.defaultValues).toEqual({ 기분: '좋음' });
  });

  it('REC-R4: 입력 항목이 없으면 빈 폼 안내 없이 저장 버튼', () => {
    const onSubmit = jest.fn();
    const tree = RecordForm({ ...formProps([]), onSubmit });
    const texts = findAll(tree, (el) => el.type === AppText).map((t) => textOf(t.props.children));
    expect(texts.some((t) => t.includes('입력할 항목'))).toBe(false);
    expect(findAll(tree, (el) => el.type === Controller)).toHaveLength(0);
    const save = buttons(tree).find((b) => b.label === recordStrings.form.save);
    expect(save).toBeDefined();
    save?.onPress();
    expect(onSubmit).toHaveBeenCalledWith({});
    expect((recordStrings.form as Record<string, unknown>).noFields).toBeUndefined();
  });

  it('REC-R4: 뒤로 키·닫기를 누르면 새로 찍을지 묻고 새로 찍기면 영상을 지우고 카메라로, 취소면 그대로', () => {
    const state = flowReducer(initialFlow, { type: 'captured', clip });
    // 저장 전 review 단계에서만 뒤로 가기(닫기 버튼·Android 뒤로 키)를 가로챈다
    expect(needsLeaveConfirm(state, false)).toBe(true);
    expect(needsLeaveConfirm(state, true)).toBe(false);
    expect(needsLeaveConfirm(initialFlow, false)).toBe(false);

    const alert = jest.fn();
    const deleteFile = jest.fn().mockResolvedValue(undefined);
    let current = state;
    const toCamera = jest.fn(() => {
      current = flowReducer(current, { type: 'retake' });
    });
    askRetake({ alert, deleteFile, toCamera }, [clip.uri]);
    expect(alert).toHaveBeenCalledWith('이 영상은 말고 새로 찍을까요?', undefined, expect.any(Array));
    const choices = alert.mock.calls[0]?.[2] as { text: string; onPress?: () => void }[];

    // 취소: 그대로
    choices.find((c) => c.text === '취소')?.onPress?.();
    expect(deleteFile).not.toHaveBeenCalled();
    expect(current).toBe(state);

    // 새로 찍기: 영상 파일을 지우고 카메라로
    choices.find((c) => c.text === '새로 찍기')?.onPress?.();
    expect(deleteFile).toHaveBeenCalledWith(clip.uri);
    expect(current).toEqual(initialFlow);
  });

  it('REC-R18: 메모가 있으면 영상 누름 영역 레이블에 메모를 함께 읽어 줌', () => {
    const find = (memo: string | null) =>
      findAll(
        RecordPreview({ uri: clip.uri, memo, caption, onPress: jest.fn() }),
        (el) => el.type === Pressable && el.props.accessibilityRole === 'button',
      )[0];
    expect(find(null)?.props.accessibilityLabel).toBe(recordStrings.preview.videoLabel);
    const label = find('오늘도 완주')?.props.accessibilityLabel as string;
    expect(label).toBe(recordStrings.preview.videoLabelWithMemo('오늘도 완주'));
    expect(label).toContain('오늘도 완주');
    expect(label).toContain(recordStrings.preview.videoLabel);
  });

  it('REC-R18: 영상을 누르면 메모 창이 열리고 쓴 메모가 영상 위에 보임, 40자 넘게 못 씀', () => {
    // 영상 영역은 버튼(메모 쓰기)이고 44pt 이상
    const onPress = jest.fn();
    const panel = RecordPreview({ uri: clip.uri, memo: null, caption, onPress });
    const tap = findAll(panel, (el) => el.type === Pressable && el.props.accessibilityRole === 'button');
    expect(tap).toHaveLength(1);
    expect(tap[0]?.props.accessibilityLabel).toBe(recordStrings.preview.videoLabel);
    const tapStyle = StyleSheet.flatten(tap[0]?.props.style as never) as { minHeight?: number };
    expect(tapStyle.minHeight).toBeGreaterThanOrEqual(touch.min);
    (tap[0]?.props.onPress as () => void)();
    expect(onPress).toHaveBeenCalledTimes(1);

    // 누르면 메모 창이 열린다
    let state = flowReducer(flowReducer(initialFlow, { type: 'captured', clip }), { type: 'openMemo' });
    expect(state.memoOpen).toBe(true);
    expect(findAll(RecordReview(reviewProps({ memoOpen: false })), (el) => el.type === MemoEditor)).toHaveLength(0);
    const editorEl = findAll(RecordReview(reviewProps({ memoOpen: true })), (el) => el.type === MemoEditor);
    expect(editorEl).toHaveLength(1);

    // 메모 창: 40자(코드 포인트)를 넘게 쓰지 못한다
    const onSave = jest.fn();
    const onCancel = jest.fn();
    setters.length = 0;
    const editor = MemoEditor({ initial: '  오늘도 완주  ', onSave, onCancel });
    expect(findAll(editor, (el) => el.type === Modal)[0]?.props.onRequestClose).toBe(onCancel);
    const input = findAll(editor, (el) => el.type === AppTextInput)[0]?.props as {
      label: string;
      onChangeText: (t: string) => void;
    };
    expect(input.label).toBe(recordStrings.memo.label);
    const setDraft = setters[0];
    input.onChangeText('가'.repeat(50));
    expect(setDraft).toHaveBeenLastCalledWith('가'.repeat(40));
    input.onChangeText('😀'.repeat(45));
    expect(Array.from(setDraft?.mock.lastCall?.[0] as string)).toHaveLength(40);
    const editorButtons = buttons(editor);
    editorButtons.find((b) => b.label === recordStrings.memo.save)?.onPress();
    expect(onSave).toHaveBeenCalledWith('  오늘도 완주  ');
    editorButtons.find((b) => b.label === recordStrings.memo.cancel)?.onPress();
    expect(onCancel).toHaveBeenCalledTimes(1);

    // 저장하면 창이 닫히고 메모가 영상 위 글자판(시각 아래)에 보인다. 글자색·어둠막은 clip-caption.test.tsx
    state = flowReducer(state, { type: 'saveMemo', memo: '  오늘도 완주  ' });
    expect(state).toMatchObject({ memo: '오늘도 완주', memoOpen: false });
    const preview = findAll(RecordReview(reviewProps({ memo: state.memo })), (el) => el.type === RecordPreview)[0];
    expect((preview?.props.caption as CaptionParts).memo).toBe('오늘도 완주');
    const withMemo = RecordPreview(preview?.props as Parameters<typeof RecordPreview>[0]);
    const shown = findAll(withMemo, (el) => el.type === ClipCaption);
    expect(shown).toHaveLength(1);
    expect((shown[0]?.props.parts as CaptionParts).memo).toBe('오늘도 완주');
    // 글자판은 누름 영역 안에 있어 누르면 메모 창이 열린다(글자판은 누름을 가로채지 않는다)
    const tapWithMemo = findAll(withMemo, (el) => el.type === Pressable && el.props.accessibilityRole === 'button')[0];
    expect(findAll(tapWithMemo?.props.children, (el) => el.type === ClipCaption)).toHaveLength(1);
  });

  it('REC-R4: 메모·입력값을 고치면 미리보기 글자판이 바로 바뀜', () => {
    const capturedAt = clip.capturedAt.toISOString();
    const previewAt = (memo: string | null, values: Record<string, unknown>) => {
      mockValues = values;
      const tree = RecordReview(reviewProps({ memo }));
      const form = findAll(tree, (el) => el.type === RecordForm)[0];
      // 폼이 지금 값(watch)으로 top을 그린다
      const formTree = RecordForm(form?.props as Parameters<typeof RecordForm>[0]);
      const preview = findAll(formTree, (el) => el.type === RecordPreview)[0];
      const shown = findAll(
        RecordPreview(preview?.props as Parameters<typeof RecordPreview>[0]),
        (el) => el.type === ClipCaption,
      );
      expect(shown).toHaveLength(1);
      return shown[0]?.props.parts as CaptionParts;
    };
    const fields = reviewProps().fields;

    const a = previewAt('처음 메모', { 거리: '3', 기분: '좋음' });
    expect(a).toEqual(
      captionParts({ captured_at: capturedAt, values: { 거리: '3', 기분: '좋음' }, memo: '처음 메모' }, fields),
    );
    expect(a).toMatchObject({ time: '10:00', memo: '처음 메모', valuesLine: '3 km · 좋음' });

    const b = previewAt('고친 메모', { 거리: '5.5' });
    expect(b).toMatchObject({ time: '10:00', memo: '고친 메모', valuesLine: '5.5 km' });

    // 메모를 지우고 값도 비우면 시각만 남는다
    expect(previewAt(null, { 거리: '' })).toMatchObject({ memo: null, valuesLine: null });
  });

  it('REC-R4: 미리보기 글자판은 영상이 놓인 사각형 위에 같은 비율로 겹침', () => {
    const parts: CaptionParts = { time: '10:00', memo: '오늘도 완주', valuesLine: '3 km', topText: null };
    // 영상 칸 크기를 받기 전(0×0)에는 0 크기, ClipCaption이 아무것도 그리지 않는다
    const tree = RecordPreview({ uri: clip.uri, memo: '오늘도 완주', caption: parts, onPress: noop });
    const shown = findAll(tree, (el) => el.type === ClipCaption);
    expect(shown[0]?.props).toMatchObject({ parts, width: 0, height: 0 });
    // 글자판 칸은 영상 칸 위에 absolute로 놓이고 누름을 가로채지 않는다
    const holder = findAll(
      tree,
      (el) => el.type !== ClipCaption && findAll(el.props.children, (c) => c === shown[0]).length > 0,
    ).at(-1);
    expect(StyleSheet.flatten(holder?.props.style as never)).toMatchObject({
      position: 'absolute',
      left: 0,
      top: 0,
      width: 0,
      height: 0,
    });
    expect(holder?.props.pointerEvents).toBe('none');
    // 칸 크기를 받으면 16:9 영상 사각형 위치·크기로 둔다
    setters.length = 0;
    const sized = RecordPreview({ uri: clip.uri, memo: '오늘도 완주', caption: parts, onPress: noop });
    const video = findAll(sized, (el) => el.props.onLayout !== undefined)[0];
    expect(video).toBeDefined();
    (video?.props.onLayout as (e: unknown) => void)({ nativeEvent: { layout: { width: 360, height: 360 } } });
    expect(setters.at(-1)).toHaveBeenLastCalledWith({ width: 360, height: 360 });
    const rect = fitRect(360, 360);
    expect(rect).toMatchObject({ y: 78.75, height: 202.5 });
  });

  it('REC-R4: 미리보기 영상 칸은 가로 16:9', () => {
    const tree = RecordPreview({ uri: clip.uri, memo: null, caption, onPress: noop });
    const video = findAll(tree, (el) => el.props.onLayout !== undefined)[0];
    expect(StyleSheet.flatten(video?.props.style as never)).toMatchObject({ width: '100%', aspectRatio: 16 / 9 });
    // 16:9 칸이면 가로 클립이 칸을 꽉 채운다(위아래 빈 띠 없음)
    expect(fitRect(320, 180)).toEqual({ x: 0, y: 0, width: 320, height: 180 });
  });
});

describe('금액 빠른 입력(REC-R20)', () => {
  type RenderProps = {
    field: { value: unknown; onChange: (v: unknown) => void; onBlur: () => void };
    fieldState: { error?: { message: string } };
  };
  // 폼의 한 항목(Controller)을 그 값으로 그린다.
  const renderField = (f: ChallengeField, value: unknown, onChange: (v: unknown) => void = noop) => {
    const tree = RecordForm(formProps([f]));
    const ctrl = findAll(tree, (el) => el.type === Controller)[0];
    const render = ctrl?.props.render as (p: RenderProps) => ReactNode;
    return render({ field: { value, onChange, onBlur: noop }, fieldState: {} });
  };
  const quickButtons = (f: ChallengeField, value: unknown, onChange: (v: unknown) => void = noop) => {
    const quick = findAll(renderField(f, value, onChange), (el) => el.type === AmountQuickInput);
    return quick.flatMap((q) =>
      findAll(AmountQuickInput(q.props as Parameters<typeof AmountQuickInput>[0]), (el) => el.type === AppButton).map(
        (b) => b.props as { label: string; accessibilityLabel: string; onPress: () => void; style?: unknown },
      ),
    );
  };

  it('REC-R20: 단위가 원인 숫자 항목에만 +1만·+5천·+1천·지우기 버튼', () => {
    const won = field('금액', 0, { unit: '원' });
    expect(quickButtons(won, '').map((b) => b.label)).toEqual(['+1만', '+5천', '+1천', '지우기']);
    // 다른 단위, 단위 없음, 숫자가 아닌 항목에는 없다
    expect(quickButtons(field('거리', 0, { unit: 'km' }), '')).toHaveLength(0);
    expect(quickButtons(field('횟수', 0), '')).toHaveLength(0);
    expect(quickButtons(field('가게', 0, { kind: 'text', unit: '원' }), '')).toHaveLength(0);
    expect(isAmountField(won)).toBe(true);
    expect(isAmountField(field('금액', 0, { unit: ' 원' }))).toBe(false);
  });

  it('REC-R20: 누를 때마다 더하고 빈 값은 0으로, 지우기는 비움', () => {
    // 계산(순수 함수): 빈 값·숫자 아님은 0, 결과는 입력란에 쓰는 문자열
    expect(addAmount('', 10000)).toBe('10000');
    expect(addAmount(undefined, 5000)).toBe('5000');
    expect(addAmount('abc', 1000)).toBe('1000');
    expect(addAmount(' 4500 ', 10000)).toBe('14500');
    expect(addAmount('12.5', 1000)).toBe('1012.5');
    expect(addAmount(3000, 5000)).toBe('8000');
    expect(addAmount('-500', 1000)).toBe('500');

    // 화면: 지금 값에 더해 입력란에 쓰고, 지우기는 비운다
    const onChange = jest.fn();
    const won = field('금액', 0, { unit: '원' });
    const [add10k, add5k, add1k, clear] = quickButtons(won, '4500', onChange);
    add10k?.onPress();
    expect(onChange).toHaveBeenLastCalledWith('14500');
    add5k?.onPress();
    expect(onChange).toHaveBeenLastCalledWith('9500');
    add1k?.onPress();
    expect(onChange).toHaveBeenLastCalledWith('5500');
    clear?.onPress();
    expect(onChange).toHaveBeenLastCalledWith('');
    const [fromEmpty] = quickButtons(won, '', onChange);
    fromEmpty?.onPress();
    expect(onChange).toHaveBeenLastCalledWith('10000');

    // 직접 입력도 그대로 된다(입력란은 그대로 있다)
    const input = findAll(renderField(won, '4500', onChange), (el) => el.type === FieldInput);
    expect(input).toHaveLength(1);
    expect(input[0]?.props.onChange).toBe(onChange);
  });

  it('REC-R20: 버튼 접근성 레이블과 44pt', () => {
    const buttonsOf = quickButtons(field('금액', 0, { unit: '원' }), '');
    expect(buttonsOf.map((b) => b.accessibilityLabel)).toEqual([
      '1만 원 더하기',
      '5천 원 더하기',
      '1천 원 더하기',
      '금액 지우기',
    ]);
    for (const b of buttonsOf) {
      const style = StyleSheet.flatten(b.style as never) as { minHeight?: number; minWidth?: number };
      expect(style.minHeight).toBeGreaterThanOrEqual(touch.min);
      expect(style.minWidth).toBeGreaterThanOrEqual(touch.min);
    }
  });
});

describe('저장 중 메모 열기 막기(REC-R18)', () => {
  it('REC-R18: 저장 중에는 영상을 눌러도 메모 창을 열지 않음', () => {
    const onPress = jest.fn();
    const tapOf = (saving: boolean) =>
      findAll(
        RecordPreview({ uri: clip.uri, memo: null, caption, onPress, saving }),
        (el) => el.type === Pressable && el.props.accessibilityRole === 'button',
      )[0]?.props;
    expect(tapOf(true)).toMatchObject({ disabled: true, accessibilityState: { disabled: true } });
    expect(tapOf(false)).toMatchObject({ disabled: false, accessibilityState: { disabled: false } });
    // 한 화면은 저장 중 상태를 영상 칸에 넘긴다
    const preview = findAll(RecordReview(reviewProps({ saving: true })), (el) => el.type === RecordPreview);
    expect(preview[0]?.props.saving).toBe(true);
  });
});
