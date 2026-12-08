import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { Modal, Pressable, StyleSheet } from 'react-native';

import { AppButton } from '@/components/ui';
import { touch } from '@/src/lib/theme';

import { emptyDraft, submitNote, type NoteDraft } from './composer-logic';
import { createFirstNoteSender } from './first-note';
import { NoteComposer } from './NoteComposer';
import { noteStrings as s } from './strings';

// 렌더러 없이 컴포넌트 함수를 직접 불러 요소 트리만 본다(MessageList.test.tsx와 같은 방식).
// mockStates에 값을 넣으면 그 순서대로 useState 처음 값 대신 돌려준다(쓴 글·고른 사람·결과 안내).
const mockStates: unknown[] = [];
jest.mock('react', () => {
  const actual = jest.requireActual<typeof import('react')>('react');
  return {
    ...actual,
    useState: (init: unknown) => [
      mockStates.length > 0 ? mockStates.shift() : typeof init === 'function' ? (init as () => unknown)() : init,
      jest.fn(),
    ],
    useEffect: () => undefined,
    useContext: () => 1,
    useSyncExternalStore: (_subscribe: unknown, getSnapshot: () => unknown) => getSnapshot(),
  };
});

type El = ReactElement<Record<string, unknown> & { children?: ReactNode }>;

function findAll(node: ReactNode, match: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) {
    for (const child of node) findAll(child, match, out);
    return out;
  }
  if (!isValidElement<Record<string, unknown> & { children?: ReactNode }>(node)) return out;
  const el = node as El;
  if (match(el)) out.push(el);
  findAll(el.props.children, match, out);
  return out;
}

const textOf = (node: ReactNode): string => {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return '';
};

const members = [
  { id: 'mom', name: '엄마' },
  { id: 'bro', name: '동생' },
];
const ok = { sent: ['mom'], skipped: [] };

/** 상태: 쓴 글, 보내는 중, 결과 안내 */
function render(
  draft: NoteDraft,
  props: Partial<Parameters<typeof NoteComposer>[0]> = {},
  result: { notice: string[]; done: boolean } | null = null,
) {
  mockStates.length = 0;
  mockStates.push(draft, false, result);
  return NoteComposer({
    direct: false,
    members,
    nameOf: (id) => members.find((m) => m.id === id)?.name ?? id,
    onSend: async () => ok,
    onClose: () => {},
    ...props,
  });
}

const sendButton = (tree: ReactNode) => findAll(tree, (el) => el.type === AppButton && el.props.label === s.send)[0]!;
const checkboxes = (tree: ReactNode) =>
  findAll(tree, (el) => el.type === Pressable && el.props.accessibilityRole === 'checkbox');

describe('NoteComposer', () => {
  it('NOTE-R1: 그룹 방에서는 받는 사람을 전체 또는 여러 명 고르고, 고르지 않으면 보내기가 막힌다', () => {
    const tree = render({ ...emptyDraft, text: '지금 뭐해요?' });
    expect(findAll(tree, (el) => el.type === Modal)).toHaveLength(1);
    expect(textOf(tree)).toContain(s.recipients);
    const boxes = checkboxes(tree);
    expect(boxes.map((b) => b.props.accessibilityLabel)).toEqual([s.all, '엄마', '동생']);
    for (const b of boxes) expect(StyleSheet.flatten(b.props.style as never)).toMatchObject({ minHeight: touch.min });
    expect(sendButton(tree).props.disabled).toBe(true);
  });

  it('NOTE-R1: 전체를 고르면 받는 사람을 null로 보낸다', () => {
    const onSend = jest.fn(async () => ok);
    const tree = render({ text: ' 지금 뭐해요? ', all: true, picked: [] }, { onSend });
    const boxes = checkboxes(tree);
    expect(boxes[0]!.props.accessibilityState).toEqual({ checked: true });
    expect(sendButton(tree).props.disabled).toBe(false);
    (sendButton(tree).props.onPress as () => void)();
    expect(onSend).toHaveBeenCalledWith('지금 뭐해요?', null);
  });

  it('NOTE-R1: 여러 명을 고르면 그 사람들에게 보낸다', () => {
    const onSend = jest.fn(async () => ok);
    const tree = render({ text: '밥 먹었어?', all: false, picked: ['mom', 'bro'] }, { onSend });
    expect(checkboxes(tree).map((b) => (b.props.accessibilityState as { checked: boolean }).checked)).toEqual([
      false,
      true,
      true,
    ]);
    (sendButton(tree).props.onPress as () => void)();
    expect(onSend).toHaveBeenCalledWith('밥 먹었어?', ['mom', 'bro']);
  });

  it('NOTE-R1: 1대1 방에서는 받는 사람 고르기가 없고 상대에게(null) 보낸다', () => {
    const onSend = jest.fn(async () => ok);
    const tree = render({ ...emptyDraft, text: '자니?' }, { direct: true, members: [members[0]!], onSend });
    expect(textOf(tree)).not.toContain(s.recipients);
    expect(checkboxes(tree)).toHaveLength(0);
    expect(sendButton(tree).props.disabled).toBe(false);
    (sendButton(tree).props.onPress as () => void)();
    expect(onSend).toHaveBeenCalledWith('자니?', null);
  });

  it('NOTE-R3: 50자를 넘으면 안내하고 보내기가 막힌다', () => {
    const tree = render({ text: '가'.repeat(51), all: true, picked: [] });
    expect(textOf(tree)).toContain(s.tooLong);
    expect(sendButton(tree).props.disabled).toBe(true);
    const fine = render({ text: '가'.repeat(50), all: true, picked: [] });
    expect(textOf(fine)).not.toContain(s.tooLong);
    expect(sendButton(fine).props.disabled).toBe(false);
  });

  it('NOTE-R9: 빠진 사람이 있으면 창을 닫지 않고 이름과 이유를 안내한다', async () => {
    const onClose = jest.fn();
    const r = await submitNote(
      { text: '뭐해?', all: true, picked: [] },
      false,
      async () => ({
        sent: ['mom'],
        skipped: [
          { userId: 'bro', reason: 'pending' },
          { userId: 'dad', reason: 'daily_limit' },
        ],
      }),
      (id) => ({ bro: '동생', dad: '아빠' })[id] ?? id,
    );
    expect(r).toEqual({ close: false, notice: [s.skippedPending('동생'), s.skippedDailyLimit('아빠')], done: true });
    const tree = render(
      { text: '뭐해?', all: true, picked: [] },
      { onClose },
      { notice: r.close ? [] : r.notice, done: true },
    );
    expect(textOf(tree)).toContain('동생님에게는 보내지 못했어요. 아직 답하지 않은 쪽지가 있어요');
    expect(textOf(tree)).toContain('아빠님에게는 오늘 보낼 수 있는 쪽지를 다 보냈어요');
    // 이미 보낸 사람에게 다시 보내지 않게 보내기는 막고, 닫기로만 닫는다
    expect(sendButton(tree).props.disabled).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
    const close = findAll(tree, (el) => el.type === AppButton && el.props.label === s.close)[0]!;
    (close.props.onPress as () => void)();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('NOTE-R1: 모두에게 보냈으면 창을 닫고, 실패하면 오류 문구와 함께 다시 보낼 수 있다', async () => {
    const nameOf = (id: string) => id;
    await expect(submitNote({ text: '뭐해?', all: true, picked: [] }, false, async () => ok, nameOf)).resolves.toEqual({
      close: true,
    });
    await expect(
      submitNote(
        { text: '뭐해?', all: true, picked: [] },
        false,
        async () => {
          throw new Error('network');
        },
        nameOf,
      ),
    ).resolves.toEqual({ close: false, notice: [s.sendFailed], done: false });
    const tree = render({ text: '뭐해?', all: true, picked: [] }, {}, { notice: [s.sendFailed], done: false });
    expect(textOf(tree)).toContain(s.sendFailed);
    expect(sendButton(tree).props.disabled).toBe(false);
  });

  it('GRP-R21: 빈 1대1 방에서 쪽지 작성 창을 열기만 하면 ensure를 부르지 않는다', async () => {
    const ensure = jest.fn(async () => 'd1');
    const send = jest.fn(async () => ({ sent: ['other'], skipped: [] }));
    const open = jest.fn();
    const sender = createFirstNoteSender({ ensure, send, open });
    // 창을 열고 그린다(보내기 전)
    render({ ...emptyDraft }, { direct: true, members: [{ id: 'other', name: '상대' }], onSend: sender.send });
    expect(ensure).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
    // 실제로 보낼 때만 방을 만들고 그 방에 null(상대)로 보낸 뒤 그 방으로 간다
    await expect(sender.send('자니?', null)).resolves.toEqual({ sent: ['other'], skipped: [] });
    expect(ensure).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith('d1', '자니?', null);
    expect(open).toHaveBeenCalledWith('d1');
  });

  it('GRP-R21: 빈 1대1 방에서 방을 만들지 못하면 보내지 않고 오류를 던진다', async () => {
    const send = jest.fn(async () => ({ sent: [], skipped: [] }));
    const open = jest.fn();
    const sender = createFirstNoteSender({
      ensure: async () => {
        throw new Error('direct_blocked');
      },
      send,
      open,
    });
    await expect(sender.send('자니?', null)).rejects.toThrow('direct_blocked');
    expect(send).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });
});
