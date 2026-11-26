import { buildMessages, chunk, deadTokens, retryableIds, type ClaimRow, type ExpoMessage } from './expo.ts';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const C = '33333333-3333-4333-8333-333333333333';

const row = (user_id: string, outbox_ids: number[], title = '우리 가족'): ClaimRow => ({
  user_id,
  title,
  body: '엄마: 밥 먹었어?',
  data: { kind: 'chat', groupId: '44444444-4444-4444-8444-444444444444' },
  thread_id: null,
  category_id: null,
  outbox_ids,
});

const msg = (to: string): ExpoMessage => ({
  to,
  title: 't',
  body: 'b',
  data: {},
  sound: 'default',
  channelId: 'default',
});

describe('buildMessages', () => {
  it('AUTH-R7: 한 사용자 토큰 2개면 메시지 2건, 토큰 없는 사용자는 0건', () => {
    const rows = [row(A, [1, 2]), row(B, [3])];
    const tokens = [
      { token: 'ExponentPushToken[a-phone]', user_id: A },
      { token: 'ExponentPushToken[a-tablet]', user_id: A },
      { token: 'ExponentPushToken[c-phone]', user_id: C },
    ];

    const { messages, owners } = buildMessages(rows, tokens);

    expect(messages).toEqual([
      {
        to: 'ExponentPushToken[a-phone]',
        title: '우리 가족',
        body: '엄마: 밥 먹었어?',
        data: { kind: 'chat', groupId: '44444444-4444-4444-8444-444444444444' },
        sound: 'default',
        channelId: 'default',
      },
      {
        to: 'ExponentPushToken[a-tablet]',
        title: '우리 가족',
        body: '엄마: 밥 먹었어?',
        data: { kind: 'chat', groupId: '44444444-4444-4444-8444-444444444444' },
        sound: 'default',
        channelId: 'default',
      },
    ]);
    expect(owners).toEqual([
      [1, 2],
      [1, 2],
    ]);
  });

  it('CHAT-R11: thread_id가 있으면 threadId로 넘겨 알림 센터에서 그룹별로 묶이게 하고, 없으면 넣지 않음', () => {
    const tokens = [{ token: 'ExponentPushToken[a-phone]', user_id: A }];
    const grouped = buildMessages([{ ...row(A, [1]), thread_id: 'group:g1' }], tokens).messages;
    expect(grouped[0]!.threadId).toBe('group:g1');
    const plain = buildMessages([row(A, [2])], tokens).messages;
    expect('threadId' in plain[0]!).toBe(false);
  });

  it('CARE-R4: category_id가 있으면 categoryId로 넘기고, 없으면 넣지 않음', () => {
    const tokens = [{ token: 'ExponentPushToken[a-phone]', user_id: A }];
    const care = buildMessages([{ ...row(A, [1]), category_id: 'care_reminder' }], tokens).messages;
    expect(care[0]!.categoryId).toBe('care_reminder');
    const plain = buildMessages([row(A, [2])], tokens).messages;
    expect('categoryId' in plain[0]!).toBe(false);
  });

  it('SOC-R3: 찌르기 메시지에는 nudge 카테고리가 붙음', () => {
    const tokens = [{ token: 'ExponentPushToken[a-phone]', user_id: A }];
    const nudgeData = { kind: 'nudge', challengeId: C, groupId: B };
    const nudge = buildMessages([{ ...row(A, [1]), data: nudgeData }], tokens).messages;
    expect(nudge[0]!.categoryId).toBe('nudge');
    // category_id가 이미 있으면 그대로 쓴다
    const given = buildMessages([{ ...row(A, [2]), data: nudgeData, category_id: 'other' }], tokens).messages;
    expect(given[0]!.categoryId).toBe('other');
    // 찌르기가 아니면 붙이지 않는다
    const chat = buildMessages([row(A, [3])], tokens).messages;
    expect('categoryId' in chat[0]!).toBe(false);
  });
});

describe('chunk', () => {
  it('CHAT-R11: 250건은 100·100·50으로 나뉨', () => {
    const xs = Array.from({ length: 250 }, (_, i) => i);
    const parts = chunk(xs);
    expect(parts.map((p) => p.length)).toEqual([100, 100, 50]);
    expect(parts.flat()).toEqual(xs);
    expect(chunk([])).toEqual([]);
    expect(chunk([1, 2, 3], 2)).toEqual([[1, 2], [3]]);
  });
});

describe('deadTokens', () => {
  it('AUTH-R7: DeviceNotRegistered 티켓의 토큰만 deadTokens에 나옴, 다른 오류는 안 나옴', () => {
    const messages = [
      msg('ExponentPushToken[ok]'),
      msg('ExponentPushToken[gone]'),
      msg('ExponentPushToken[too-big]'),
      msg('ExponentPushToken[weird]'),
    ];
    const tickets: unknown[] = [
      { status: 'ok', id: 'x' },
      { status: 'error', message: '...', details: { error: 'DeviceNotRegistered' } },
      { status: 'error', message: '...', details: { error: 'MessageTooBig' } },
      null,
    ];
    expect(deadTokens(messages, tickets)).toEqual(['ExponentPushToken[gone]']);

    // 티켓 수가 모자라도 터지지 않는다
    expect(deadTokens(messages, [])).toEqual([]);
    expect(deadTokens(messages, [{ status: 'error' }, { status: 'error', details: 'DeviceNotRegistered' }])).toEqual(
      [],
    );
  });
});

describe('retryableIds', () => {
  it('CHAT-R8: 503·429·네트워크 실패면 retryableIds가 그 묶음 id, 400이면 빈 배열', () => {
    const owners = [[1, 2], [1, 2], [3]];
    expect(retryableIds(owners, { ok: false, status: 503 }).sort()).toEqual([1, 2, 3]);
    expect(retryableIds(owners, { ok: false, status: 500 }).sort()).toEqual([1, 2, 3]);
    expect(retryableIds(owners, { ok: false, status: 429 }).sort()).toEqual([1, 2, 3]);
    // 네트워크 실패(응답 없음)는 status 0으로 넘긴다
    expect(retryableIds(owners, { ok: false, status: 0 }).sort()).toEqual([1, 2, 3]);

    expect(retryableIds(owners, { ok: false, status: 400 })).toEqual([]);
    expect(retryableIds(owners, { ok: true, status: 200 })).toEqual([]);
  });
});
