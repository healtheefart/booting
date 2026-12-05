import type { ChatMessage } from './message-cache';
import {
  findOrLoad,
  LOOKUP_FAILED,
  openReplyToRecord,
  quoteView,
  replyColumns,
  replyRefOf,
  replyTargetFromParam,
  type QuoteLookup,
  type RecordQuote,
} from './reply';
import { chatStrings as s } from './strings';

// social index가 끌어오는 네이티브 모듈은 가짜로 바꾼다(순수 함수만 쓴다).
jest.mock('@/src/lib/supabase', () => ({ getSupabase: () => ({}) }));
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const msg = (id: string, extra: Partial<ChatMessage> = {}): ChatMessage => ({
  id,
  group_id: 'g1',
  sender_id: 'u2',
  type: 'text',
  body: '밥 먹었어?\n둘째 줄',
  ref_type: null,
  ref_id: null,
  created_at: '2026-12-03T00:12:00Z',
  ...extra,
});

const rec: RecordQuote = {
  id: 'r1',
  user_id: 'u3',
  challenge_id: 'c1',
  day_key: '2026-12-03',
  captured_at: '2026-12-03T06:20:00Z',
  title: '헬스',
  thumbUrl: 'https://signed/thumb',
};

const lookup = (
  messages: Record<string, ReturnType<QuoteLookup['message']>>,
  records: Record<string, ReturnType<QuoteLookup['record']>> = {},
): QuoteLookup => ({
  message: (id) => messages[id],
  record: (id) => records[id],
  nameOf: (id) => (id === 'u2' ? '엄마' : id === 'u3' ? '아빠' : '알 수 없는 사용자'),
});

describe('reply', () => {
  it('CHAT-R19: 기록에 답장하면 그 기록 그룹 채팅이 열리고 기록이 붙음', () => {
    const router = { push: jest.fn() };
    openReplyToRecord(router, 'g1', 'r1');
    expect(router.push).toHaveBeenCalledWith('/group/g1?replyRecord=r1');
    // 그룹 화면은 replyRecord 쿼리로 채팅을 열고 그 기록을 입력창 위에 붙인다
    expect(replyTargetFromParam('r1')).toEqual({ kind: 'record', id: 'r1' });
    expect(replyTargetFromParam(undefined)).toBeNull();
    expect(replyTargetFromParam('')).toBeNull();
    expect(replyTargetFromParam(['r1', 'r2'])).toEqual({ kind: 'record', id: 'r1' });
  });

  it('CHAT-R19: 메시지 미리보기는 이름과 한 줄(사진은 "사진"), 기록은 썸네일·이름·기본 제목·시각', () => {
    const l = lookup(
      {
        m1: msg('m1'),
        m2: msg('m2', { type: 'image', body: null }),
        m3: msg('m3', { type: 'system', sender_id: null, body: '아빠가 헬스를 기록했어요' }),
        m4: msg('m4', { sender_id: null, author_deleted: true }),
        m5: msg('m5', { body: '가'.repeat(45) }),
      },
      { r1: rec, r2: { ...rec, id: 'r2', thumbUrl: null } },
    );
    expect(quoteView({ kind: 'message', id: 'm1' }, l)).toEqual({
      state: 'ok',
      kind: 'message',
      name: '엄마',
      line: '밥 먹었어?',
      messageId: 'm1',
    });
    expect(quoteView({ kind: 'message', id: 'm2' }, l)).toMatchObject({ state: 'ok', name: '엄마', line: s.photo });
    // 안내 메시지는 이름 없이 본문만
    expect(quoteView({ kind: 'message', id: 'm3' }, l)).toMatchObject({
      state: 'ok',
      name: null,
      line: '아빠가 헬스를 기록했어요',
    });
    // 긴 본문은 앞부분만
    expect(quoteView({ kind: 'message', id: 'm5' }, l)).toMatchObject({ line: `${'가'.repeat(40)}…` });
    // 계정을 지운 작성자는 "탈퇴한 사용자"
    expect(quoteView({ kind: 'message', id: 'm4' }, l)).toMatchObject({ state: 'ok', name: '탈퇴한 사용자' });
    // 기록: 썸네일·이름·기본 제목·촬영 시각(KST)
    expect(quoteView({ kind: 'record', id: 'r1' }, l)).toEqual({
      state: 'ok',
      kind: 'record',
      name: '아빠',
      title: '헬스',
      time: '12월 3일 오후 3:20',
      thumbUrl: 'https://signed/thumb',
      route: '/challenge/c1/reel/u3/2026-12-03?start=r1',
    });
    // 영상 보관 기간이 지났으면 썸네일만 비우고 이동은 된다
    expect(quoteView({ kind: 'record', id: 'r2' }, l)).toMatchObject({
      state: 'ok',
      thumbUrl: null,
      route: '/challenge/c1/reel/u3/2026-12-03?start=r2',
    });
    // 아직 모르면 불러오는 중, 조회 실패는 strings 문장
    expect(quoteView({ kind: 'message', id: 'zz' }, l)).toEqual({ state: 'loading', text: s.quoteLoading });
    expect(quoteView({ kind: 'record', id: 'r9' }, lookup({}, { r9: LOOKUP_FAILED }))).toEqual({
      state: 'failed',
      text: s.quoteLoadFailed,
    });
  });

  it('CHAT-R19: 보내는 답장 칸과 받은 행의 붙은 것', () => {
    expect(replyColumns({ kind: 'message', id: 'm1' })).toEqual({
      reply_kind: 'message',
      reply_to_message_id: 'm1',
      reply_to_record_id: null,
    });
    expect(replyColumns({ kind: 'record', id: 'r1' })).toEqual({
      reply_kind: 'record',
      reply_to_message_id: null,
      reply_to_record_id: 'r1',
    });
    expect(replyColumns(undefined)).toEqual({});
    expect(replyRefOf(msg('a'))).toBeNull();
    expect(replyRefOf(msg('a', { reply_kind: 'message', reply_to_message_id: 'm1' }))).toEqual({
      kind: 'message',
      id: 'm1',
    });
    // 원래 것이 지워지면 대상 칸만 null
    expect(replyRefOf(msg('a', { reply_kind: 'record', reply_to_record_id: null }))).toEqual({
      kind: 'record',
      id: null,
    });
  });

  it('CHAT-R19: 붙은 메시지를 누르면 그 위치까지 불러와 스크롤·강조', async () => {
    // 처음엔 없고, 두 페이지를 더 불러오면 보인다
    let pages = 1;
    const loadMore = jest.fn(async () => {
      pages += 1;
    });
    const found = await findOrLoad({
      find: () => (pages >= 3 ? 62 : -1),
      hasMore: () => true,
      loadMore,
    });
    expect(found).toBe(62);
    expect(loadMore).toHaveBeenCalledTimes(2);
    // 이미 불러온 것이면 더 부르지 않는다
    const none = jest.fn(async () => undefined);
    await expect(findOrLoad({ find: () => 4, hasMore: () => true, loadMore: none })).resolves.toBe(4);
    expect(none).not.toHaveBeenCalled();
    // 더 없으면 -1(이동하지 않음)
    await expect(findOrLoad({ find: () => -1, hasMore: () => false, loadMore: none })).resolves.toBe(-1);
    // 상한 없이 더 불러올 페이지가 없을 때까지 불러오고, 끝까지 못 찾으면 -1(이동 없음)
    let left = 80;
    const deep = jest.fn(async () => {
      left -= 1;
    });
    await expect(findOrLoad({ find: () => -1, hasMore: () => left > 0, loadMore: deep })).resolves.toBe(-1);
    expect(deep).toHaveBeenCalledTimes(80);
    // 아주 오래된 것도(60페이지 뒤) 찾는다
    let page = 0;
    await expect(
      findOrLoad({
        find: () => (page >= 60 ? 1799 : -1),
        hasMore: () => true,
        loadMore: async () => {
          page += 1;
        },
      }),
    ).resolves.toBe(1799);
  });

  it('CHAT-R19: 붙은 기록을 누르면 하루 영상을 그 클립부터 엶', () => {
    const v = quoteView({ kind: 'record', id: 'r1' }, lookup({}, { r1: rec }));
    expect(v.state === 'ok' && v.kind === 'record' ? v.route : null).toBe('/challenge/c1/reel/u3/2026-12-03?start=r1');
  });
});
