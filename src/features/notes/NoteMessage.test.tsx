import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { Pressable } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';

import { AppButton, AppText } from '@/components/ui';

import { NoteMessage } from './NoteMessage';
import { NoteReplyMessage, NoteReplyVideo } from './NoteReplyMessage';
import type { NoteDetail } from './queries';
import { noteStrings as s } from './strings';

jest.mock('react', () => {
  const actual = jest.requireActual<typeof import('react')>('react');
  return { ...actual, useContext: () => 1, useSyncExternalStore: (_s: unknown, get: () => unknown) => get() };
});
const mockPlayer = { play: jest.fn(), replay: jest.fn(), currentTime: 3 };
jest.mock('expo-video', () => ({ useVideoPlayer: jest.fn(() => mockPlayer), VideoView: jest.fn(() => null) }));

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

const NOTE = 'n1';
const now = new Date('2026-12-08T05:00:00Z');
const message = { id: 'm1', sender_id: 'mom', body: '지금 뭐해요?', note_id: NOTE };
const names: Record<string, string> = { mom: '엄마', me: '나', bro: '동생', dad: '아빠' };
const nameOf = (id: string | null) => (id ? (names[id] ?? '알 수 없는 사용자') : '알 수 없는 사용자');

const detail = (over: Partial<NoteDetail> = {}): NoteDetail => ({
  id: NOTE,
  senderId: 'mom',
  audience: 'all',
  expiresAt: '2026-12-08T10:00:00Z',
  body: '지금 뭐해요?',
  recipients: [
    { recipientId: 'me', repliedAt: null, videoPath: null, memo: null },
    { recipientId: 'bro', repliedAt: '2026-12-08T04:00:00Z', videoPath: 'g/notes/n1/bro-c.mp4', memo: '산책' },
  ],
  ...over,
});

const note = (props: Partial<Parameters<typeof NoteMessage>[0]> = {}) =>
  NoteMessage({ message, senderName: '엄마', myId: 'me', nameOf, detail: detail(), now, onReply: () => {}, ...props });

const replyButtons = (tree: ReactNode) => findAll(tree, (el) => el.type === AppButton && el.props.label === s.reply);

describe('NoteMessage', () => {
  it('NOTE-R5: 답장을 기다리는 받는 사람에게만 [답장하기]가 있고 누르면 그 쪽지로 간다', () => {
    const onReply = jest.fn();
    const tree = note({ onReply });
    const [button] = replyButtons(tree);
    expect(button).toBeDefined();
    expect(button!.props.accessibilityLabel).toBe(s.reply);
    (button!.props.onPress as () => void)();
    expect(onReply).toHaveBeenCalledWith(NOTE);
    // 보낸 사람, 받는 사람이 아닌 멤버, 이미 답한 사람, 기한이 지난 사람에게는 없다
    expect(replyButtons(note({ myId: 'mom' }))).toHaveLength(0);
    expect(replyButtons(note({ myId: 'dad' }))).toHaveLength(0);
    expect(replyButtons(note({ myId: 'bro' }))).toHaveLength(0);
    expect(replyButtons(note({ now: new Date('2026-12-08T10:00:00Z') }))).toHaveLength(0);
  });

  it('CHAT-R16·NOTE-R13: 보낸 사람·글·받는 사람별 상태를 보이고 접근성 레이블로 읽어 준다', () => {
    const tree = note();
    const text = textOf(tree);
    expect(text).toContain(s.noteHeader('엄마'));
    expect(text).toContain('지금 뭐해요?');
    expect(text).toContain(s.state.waiting);
    expect(text).toContain(s.state.replied);
    const label = findAll(tree, (el) => el.type === Pressable)[0]!.props.accessibilityLabel as string;
    expect(label).toContain('엄마');
    expect(label).toContain('지금 뭐해요?');
    expect(label).toContain(`나 ${s.state.waiting}`);
    expect(label).toContain(`동생 ${s.state.replied}`);
  });

  it('NOTE-R7·NOTE-R13: 기한이 지나 답하지 않은 사람은 답장 시간이 지났어요', () => {
    const tree = note({ now: new Date('2026-12-08T11:00:00Z') });
    expect(textOf(tree)).toContain(s.state.expired);
    const label = findAll(tree, (el) => el.type === Pressable)[0]!.props.accessibilityLabel as string;
    expect(label).toContain(s.state.expired);
  });

  it('NOTE-R2: 1대1·일부 쪽지는 받는 사람 한 명의 상태만 보인다', () => {
    const tree = note({
      detail: detail({
        audience: 'some',
        recipients: [{ recipientId: 'me', repliedAt: null, videoPath: null, memo: null }],
      }),
    });
    const text = textOf(tree);
    expect(text).toContain(s.state.waiting);
    expect(text).not.toContain('동생');
    expect(replyButtons(tree)).toHaveLength(1);
  });

  it('NOTE-R13: 큰 글씨에서도 쪽지 글이 잘리지 않는다(numberOfLines 없음)', () => {
    const tree = note();
    const texts = findAll(tree, (el) => el.type === AppText);
    const bodyText = texts.find((el) => textOf(el.props.children) === '지금 뭐해요?')!;
    expect(bodyText).toBeDefined();
    for (const t of texts) expect(t.props.numberOfLines).toBeUndefined();
  });

  it('CHAT-R16: 상세가 아직 안 왔으면 글만 보이고 [답장하기]가 없다', () => {
    const tree = note({ detail: undefined });
    expect(textOf(tree)).toContain('지금 뭐해요?');
    expect(textOf(tree)).not.toContain(s.state.waiting);
    expect(replyButtons(tree)).toHaveLength(0);
  });

  it('SOC-R5: 길게 누르기 메뉴와 접근성 동작을 말풍선에 그대로 붙인다', () => {
    const onLongPress = jest.fn();
    const tree = note({ pressProps: { onLongPress } });
    expect(findAll(tree, (el) => el.type === Pressable)[0]!.props.onLongPress).toBe(onLongPress);
  });
});

describe('NoteReplyMessage', () => {
  const reply = { id: 'm2', sender_id: 'bro', note_id: NOTE };

  it('NOTE-R5·NOTE-R13: OO님의 답장 아래 쪽지 글과 메모, 영상을 보이고 레이블로 읽어 준다', () => {
    const tree = NoteReplyMessage({
      message: reply,
      senderName: '동생',
      detail: detail(),
      videoUrl: 'https://signed/x',
    });
    const text = textOf(tree);
    expect(text).toContain(s.replyHeader('동생'));
    expect(text).toContain('지금 뭐해요?');
    expect(text).toContain('산책');
    const video = findAll(tree, (el) => el.type === NoteReplyVideo)[0]!;
    expect(video.props.url).toBe('https://signed/x');
    const label = findAll(tree, (el) => el.type === Pressable)[0]!.props.accessibilityLabel as string;
    expect(label).toContain(s.replyHeader('동생'));
    expect(label).toContain('지금 뭐해요?');
    expect(label).toContain('산책');
    // 서명 URL은 레이블 등 화면 글자에 새지 않는다
    expect(label).not.toContain('signed');
  });

  it('NOTE-R10: 영상 경로가 없으면(보관 만료) 영상 칸을 그리지 않는다', () => {
    const expired = detail({
      recipients: [{ recipientId: 'bro', repliedAt: '2026-12-08T04:00:00Z', videoPath: null, memo: null }],
    });
    const tree = NoteReplyMessage({ message: reply, senderName: '동생', detail: expired, videoUrl: undefined });
    expect(findAll(tree, (el) => el.type === NoteReplyVideo)).toHaveLength(0);
    expect(textOf(tree)).toContain(s.replyHeader('동생'));
  });

  it('NOTE-R12: 쪽지 보낸 사람을 차단했으면 원래 쪽지 글을 보이지 않는다', () => {
    const tree = NoteReplyMessage({
      message: reply,
      senderName: '동생',
      detail: detail(),
      videoUrl: undefined,
      hideNoteBody: true,
    });
    expect(textOf(tree)).not.toContain('지금 뭐해요?');
    const label = findAll(tree, (el) => el.type === Pressable)[0]!.props.accessibilityLabel as string;
    expect(label).not.toContain('지금 뭐해요?');
  });

  it('NOTE-R5: 영상은 눌러서 재생한다', () => {
    const tree = NoteReplyVideo({ url: 'https://signed/x' });
    expect(useVideoPlayer).toHaveBeenCalledWith('https://signed/x', expect.any(Function));
    expect(findAll(tree, (el) => el.type === VideoView)).toHaveLength(1);
    const play = findAll(tree, (el) => el.type === Pressable && el.props.accessibilityLabel === s.playReply)[0]!;
    (play.props.onPress as () => void)();
    expect(mockPlayer.replay).toHaveBeenCalledTimes(1);
  });
});
