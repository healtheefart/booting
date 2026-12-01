import { chunkByOwner, runSendPush, type PostResult, type SendPushDeps } from './run.ts';
import type { ClaimRow, ExpoMessage } from './expo.ts';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const SECRET = 'test-secret';
const AUTH = `Bearer ${SECRET}`;

const row = (user_id: string, id: number, body = '엄마: 밥 먹었어?'): ClaimRow => ({
  user_id,
  title: '우리 가족',
  body,
  data: { kind: 'chat', groupId: '44444444-4444-4444-8444-444444444444' },
  thread_id: null,
  category_id: null,
  outbox_ids: [id],
});

const okTickets = (n: number): PostResult => ({
  ok: true,
  status: 200,
  tickets: Array.from({ length: n }, () => ({ status: 'ok', id: 'x' })),
});

type Fake = SendPushDeps & {
  claims: number;
  posted: ExpoMessage[][];
  deleted: string[];
  unclaimed: number[];
  retriedDevices: { ids: number[]; tokens: string[] }[];
  logs: string[];
};

function fake(opts: {
  batches: ClaimRow[][];
  tokens: { token: string; user_id: string }[];
  post?: (messages: ExpoMessage[]) => PostResult | Promise<PostResult>;
}): Fake {
  const f: Fake = {
    secret: SECRET,
    claims: 0,
    posted: [],
    deleted: [],
    unclaimed: [],
    retriedDevices: [],
    logs: [],
    async claim() {
      const b = opts.batches[f.claims] ?? [];
      f.claims += 1;
      return b;
    },
    async tokensFor(userIds) {
      return opts.tokens.filter((t) => userIds.includes(t.user_id));
    },
    async post(messages) {
      f.posted.push(messages);
      return opts.post ? opts.post(messages) : okTickets(messages.length);
    },
    async deleteTokens(tokens) {
      f.deleted.push(...tokens);
    },
    async unclaim(ids) {
      f.unclaimed.push(...ids);
    },
    async retryDevices(ids, tokens) {
      f.retriedDevices.push({ ids, tokens });
    },
    log(line) {
      f.logs.push(line);
    },
  };
  return f;
}

describe('runSendPush', () => {
  it('CHAT-R8: 인증 실패면 401이고 claim을 부르지 않음', async () => {
    const f = fake({ batches: [[row(A, 1)]], tokens: [] });
    expect((await runSendPush('Bearer wrong', f)).status).toBe(401);
    expect((await runSendPush(null, f)).status).toBe(401);
    expect(f.claims).toBe(0);
  });

  it('CHAT-R8: secret이 비어 있으면 누구도 통과하지 못함', async () => {
    const f = { ...fake({ batches: [], tokens: [] }), secret: '' };
    expect((await runSendPush('Bearer ', f)).status).toBe(401);
  });

  it('CHAT-R11: 빈 batch가 나올 때까지 최대 5번 claim', async () => {
    const tokens = [{ token: 'ExponentPushToken[a]', user_id: A }];
    const stops = fake({ batches: [[row(A, 1)], [row(A, 2)], []], tokens });
    const r = await runSendPush(AUTH, stops);
    expect(r.status).toBe(200);
    expect(stops.claims).toBe(3);
    expect(stops.posted.flat()).toHaveLength(2);

    const many = Array.from({ length: 10 }, (_, i) => [row(A, i + 1)]);
    const capped = fake({ batches: many, tokens });
    await runSendPush(AUTH, capped);
    expect(capped.claims).toBe(5);
  });

  it('AUTH-R7: DeviceNotRegistered 토큰은 push_tokens에서 지움', async () => {
    const tokens = [
      { token: 'ExponentPushToken[old]', user_id: A },
      { token: 'ExponentPushToken[new]', user_id: A },
    ];
    const f = fake({
      batches: [[row(A, 1)]],
      tokens,
      post: (ms) => ({
        ok: true,
        status: 200,
        tickets: ms.map((m) =>
          m.to === 'ExponentPushToken[old]'
            ? { status: 'error', details: { error: 'DeviceNotRegistered' } }
            : { status: 'ok', id: 'x' },
        ),
      }),
    });
    await runSendPush(AUTH, f);
    expect(f.deleted).toEqual(['ExponentPushToken[old]']);
    expect(f.unclaimed).toEqual([]);
  });

  it('CHAT-R8: 5xx·네트워크 실패 묶음은 unclaim_push', async () => {
    const tokens = [{ token: 'ExponentPushToken[a]', user_id: A }];
    const down = fake({
      batches: [[row(A, 1), row(A, 2)], [row(A, 3)]],
      tokens,
      post: () => ({ ok: false, status: 503, tickets: [] }),
    });
    await runSendPush(AUTH, down);
    expect(down.unclaimed.sort()).toEqual([1, 2]);
    // 되돌린 행을 같은 호출에서 곧바로 다시 잡지 않는다(다음 cron에서 다시 보냄)
    expect(down.claims).toBe(1);

    const offline = fake({ batches: [[row(A, 7)]], tokens, post: () => ({ ok: false, status: 0, tickets: [] }) });
    await runSendPush(AUTH, offline);
    expect(offline.unclaimed).toEqual([7]);

    const bad = fake({ batches: [[row(A, 9)], []], tokens, post: () => ({ ok: false, status: 400, tickets: [] }) });
    await runSendPush(AUTH, bad);
    expect(bad.unclaimed).toEqual([]);
  });

  it('CHAT-R8: 티켓 일시 오류는 그 기기만 다시 보냄', async () => {
    const phone = 'ExponentPushToken[phone]';
    const tablet = 'ExponentPushToken[tablet]';
    const f = fake({
      batches: [[row(A, 1), row(B, 2)], [row(A, 3)]],
      tokens: [
        { token: phone, user_id: A },
        { token: tablet, user_id: A },
        { token: 'ExponentPushToken[b]', user_id: B },
      ],
      post: (ms) => ({
        ok: true,
        status: 200,
        tickets: ms.map((m) =>
          m.to === tablet
            ? { status: 'error', message: 'rate', details: { error: 'MessageRateExceeded' } }
            : { status: 'ok', id: 'x' },
        ),
      }),
    });
    const r = await runSendPush(AUTH, f);
    // 행 1의 태블릿만 다시 보낼 대상으로 넘기고, 행 전체를 되돌리지 않는다(휴대폰·B는 이미 받음)
    expect(f.retriedDevices).toEqual([{ ids: [1], tokens: [tablet] }]);
    expect(f.unclaimed).toEqual([]);
    expect(f.deleted).toEqual([]);
    expect(r.body.retried).toBe(1);
    // 같은 호출에서 곧바로 다시 잡지 않는다(다음 cron에서 다시 보냄)
    expect(f.claims).toBe(1);
  });

  it('CHAT-R8: 다른 기기에는 다시 보내지 않음', async () => {
    const tablet = 'ExponentPushToken[tablet]';
    const f = fake({
      batches: [[{ ...row(A, 1), target_tokens: [tablet] }], []],
      tokens: [
        { token: 'ExponentPushToken[phone]', user_id: A },
        { token: tablet, user_id: A },
      ],
    });
    await runSendPush(AUTH, f);
    expect(f.posted.flat().map((m) => m.to)).toEqual([tablet]);
    expect(f.retriedDevices).toEqual([]);
  });

  it('CHAT-R8: 로그에는 건수만 남고 토큰·본문은 없음', async () => {
    const body = '엄마: 비밀 이야기';
    const f = fake({
      batches: [[row(A, 1, body)], []],
      tokens: [{ token: 'ExponentPushToken[secret-device]', user_id: A }],
    });
    await runSendPush(AUTH, f);
    const all = f.logs.join('\n');
    expect(f.logs.length).toBeGreaterThan(0);
    expect(all).not.toContain('ExponentPushToken');
    expect(all).not.toContain(body);
    expect(all).not.toContain(A);
  });

  it('CHAT-R8: 토큰 조회가 실패하면 잡은 행을 되돌리고 멈춤', async () => {
    const f = fake({ batches: [[row(A, 1), row(B, 2)], [row(A, 3)]], tokens: [] });
    f.tokensFor = async () => {
      throw new Error('db down');
    };
    const r = await runSendPush(AUTH, f);
    expect(r.status).toBe(500);
    expect(f.unclaimed.sort()).toEqual([1, 2]);
    expect(f.claims).toBe(1);
    expect(f.posted).toEqual([]);
  });

  it('CHAT-R8: 토큰이 없는 사용자의 행은 보낼 것 없이 끝남', async () => {
    const f = fake({ batches: [[row(B, 1)], []], tokens: [] });
    const r = await runSendPush(AUTH, f);
    expect(r.status).toBe(200);
    expect(f.posted).toEqual([]);
  });
});

describe('chunkByOwner', () => {
  const m = (to: string): ExpoMessage => ({
    to,
    title: 't',
    body: 'b',
    data: {},
    sound: 'default',
    channelId: 'default',
  });

  it('CHAT-R8: 한 사용자의 기기 메시지는 같은 청크에 들어감', () => {
    // 행 1(기기 2), 행 2(기기 2), 행 3(기기 1). 크기 3이면 행 2가 두 청크로 갈라지지 않아야 한다.
    const messages = [m('a1'), m('a2'), m('b1'), m('b2'), m('c1')];
    const owners = [[1], [1], [2], [2], [3]];
    const chunks = chunkByOwner(messages, owners, 3);
    expect(chunks.map((c) => c.messages.map((x) => x.to))).toEqual([
      ['a1', 'a2'],
      ['b1', 'b2', 'c1'],
    ]);
    expect(chunks.map((c) => c.owners)).toEqual([
      [[1], [1]],
      [[2], [2], [3]],
    ]);
  });

  it('CHAT-R11: 250건은 100·100·50으로 나뉨', () => {
    const messages = Array.from({ length: 250 }, (_, i) => m(`t${i}`));
    const owners = messages.map((_, i) => [i + 1]);
    expect(chunkByOwner(messages, owners).map((c) => c.messages.length)).toEqual([100, 100, 50]);
  });

  it('CHAT-R8: 한 행의 기기가 청크 크기보다 많으면 그 행만 크기대로 나눔', () => {
    const messages = [m('x'), m('y1'), m('y2'), m('y3')];
    const owners = [[1], [2], [2], [2]];
    expect(chunkByOwner(messages, owners, 2).map((c) => c.messages.map((x) => x.to))).toEqual([
      ['x'],
      ['y1', 'y2'],
      ['y3'],
    ]);
  });
});
