/**
 * push_outbox 대상 계산과 바로 발송·그룹별 묶음 표시(03-chat, ADR-0018). 채팅 쓰기 정책(M2 Task 2)이 아직 없으므로
 * text 메시지는 관리자 연결(RLS 우회)로 넣는다. 트리거는 누가 넣든 똑같이 돈다.
 */
import { randomUUID } from 'node:crypto';
import { createTestDb, pgErrorCode, type TestDb } from './helpers/db';
import { kst, makeChallenge, recordAt } from './helpers/fixtures';

let db: TestDb;
beforeAll(async () => {
  db = await createTestDb();
});
afterEach(async () => {
  await db.setNow(null);
});
afterAll(async () => {
  await db.close();
});

const onboarded = (nickname?: string) => db.createUser({ nickname, onboarded: true });

async function sendText(groupId: string, senderId: string, body: string, id: string = randomUUID()): Promise<string> {
  await db.admin.query(
    `insert into public.messages (id, group_id, sender_id, type, body) values ($1, $2, $3, 'text', $4)`,
    [id, groupId, senderId, body],
  );
  return id;
}

type Claimed = {
  user_id: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
  thread_id: string | null;
  outbox_ids: number[];
};

async function claim(userId?: string): Promise<Claimed[]> {
  const rows = await db.asService(async (q) => {
    const r = await q.query<Claimed>(
      'select user_id::text as user_id, title, body, data, thread_id, outbox_ids::int[] as outbox_ids from public.claim_push_batch()',
    );
    return r.rows;
  });
  return userId ? rows.filter((r) => r.user_id === userId) : rows;
}

describe('대상 계산', () => {
  it('CHAT-R8: text 메시지는 보낸 사람을 뺀 현재 멤버마다 outbox 1행', async () => {
    const a = await onboarded('엄마');
    const b = await onboarded();
    const c = await onboarded();
    const gid = await db.seedGroup(a, [b, c], '우리집');
    const mid = await sendText(gid, a, '밥 먹었어?');

    const rows = await db.outbox({ groupId: gid });
    expect(rows.map((r) => r.user_id).sort()).toEqual([b, c].sort());
    for (const r of rows) {
      expect(r).toMatchObject({
        kind: 'chat',
        message_id: mid,
        title: '우리집',
        body: '엄마: 밥 먹었어?',
        data: { kind: 'chat', groupId: gid },
        sent_at: null,
      });
    }
  });

  it('CHAT-R8: 나간 멤버는 받지 않음', async () => {
    const a = await onboarded();
    const b = await onboarded();
    const c = await onboarded();
    const gid = await db.seedGroup(a, [b, c]);
    await db.as(c, (q) => q.query('select public.leave_group($1)', [gid]));
    await sendText(gid, a, '안녕');
    expect((await db.outbox({ groupId: gid })).map((r) => r.user_id)).toEqual([b]);
  });

  it('CHAT-R10: chat_muted 멤버는 chat 행 없음(activity는 CHAT-R18)', async () => {
    const a = await onboarded();
    const b = await onboarded();
    const c = await onboarded();
    const gid = await db.seedGroup(a, [b, c]);
    await db.admin.query('update public.group_members set chat_muted = true where group_id = $1 and user_id = $2', [
      gid,
      c,
    ]);
    const cid = await makeChallenge(db, a, { group_id: gid });

    await sendText(gid, a, '안녕');
    await recordAt(db, a, cid, kst('2026-11-23 10:00'));

    const rows = await db.outbox({ groupId: gid });
    expect(rows.filter((r) => r.user_id === c && r.kind === 'chat')).toEqual([]);
    expect(rows.filter((r) => r.user_id === b).map((r) => r.kind)).toEqual(['chat', 'activity']);
  });

  it('CHAT-R14: 기록하면 기록한 사람을 뺀 멤버에게 activity 행, 본문에 받는 사람 custom_title(없으면 기본 제목)', async () => {
    const a = await onboarded('아빠');
    const b = await onboarded();
    const c = await onboarded();
    const gid = await db.seedGroup(a, [b, c], '가족');
    const cid = await makeChallenge(db, a, { group_id: gid, title: '헬스 30일' });
    await db.as(b, async (q) => {
      await q.query('select public.join_challenge($1)', [cid]);
      await q.query('select public.set_custom_title($1, $2)', [cid, '아빠 운동']);
    });

    const rid = await recordAt(db, a, cid, kst('2026-11-23 10:00'));
    const msg = await db.admin.query<{ id: string }>(
      `select id::text as id from public.messages where ref_type = 'record' and ref_id = $1`,
      [rid],
    );
    const mid = msg.rows[0]!.id;

    const rows = await db.outbox({ groupId: gid });
    expect(rows.map((r) => r.user_id).sort()).toEqual([b, c].sort());
    const byUser = Object.fromEntries(rows.map((r) => [r.user_id, r]));
    expect(byUser[b]).toMatchObject({
      kind: 'activity',
      message_id: mid,
      title: '가족',
      body: "아빠님이 '아빠 운동' 기록을 남겼어요",
      data: { kind: 'activity', groupId: gid, messageId: mid },
    });
    expect(byUser[c]).toMatchObject({ kind: 'activity', body: "아빠님이 '헬스 30일' 기록을 남겼어요" });
  });

  it('CHAT-R14: 활동 소식 data에 challengeId·userId·dayKey가 들어감', async () => {
    const a = await onboarded('아빠');
    const b = await onboarded();
    const gid = await db.seedGroup(a, [b], '가족');
    const cid = await makeChallenge(db, a, { group_id: gid });

    // 03:59 KST 기록은 전날(11/22) 하루 영상이다
    const rid = await recordAt(db, a, cid, kst('2026-11-23 03:59'));
    const msg = await db.admin.query<{ id: string }>(
      `select id::text as id from public.messages where ref_type = 'record' and ref_id = $1`,
      [rid],
    );

    const rows = await db.outbox({ groupId: gid });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.data).toEqual({
      kind: 'activity',
      groupId: gid,
      messageId: msg.rows[0]!.id,
      challengeId: cid,
      userId: a,
      dayKey: '2026-11-22',
    });
  });

  it('CHAT-R15: 입장·나가기·방장 변경·챌린지 만듦 system 메시지는 outbox 행 없음', async () => {
    const a = await onboarded();
    const b = await onboarded();
    const c = await onboarded();
    const gid = await db.seedGroup(a, [b, c]); // 입장 2건
    await makeChallenge(db, b, { group_id: gid }); // 챌린지 만듦
    await db.as(a, (q) => q.query('select public.leave_group($1)', [gid])); // 나가기 + 방장 변경

    const kinds = await db.admin.query<{ body: string }>(
      `select body from public.messages where group_id = $1 and type = 'system'`,
      [gid],
    );
    expect(kinds.rows.length).toBe(5);
    expect(await db.outbox({ groupId: gid })).toEqual([]);
  });

  it('CHAT-R2: 중복 INSERT 실패 시 outbox 행이 늘지 않음', async () => {
    const a = await onboarded();
    const b = await onboarded();
    const gid = await db.seedGroup(a, [b]);
    const id = randomUUID();
    await sendText(gid, a, '한 번', id);
    expect(await pgErrorCode(sendText(gid, a, '한 번', id))).toBe('23505');
    expect((await db.outbox({ groupId: gid })).length).toBe(1);
  });

  it("CHAT-R8: 본문 101자는 100자 + '…'", async () => {
    const a = await onboarded('엄마');
    const b = await onboarded();
    const gid = await db.seedGroup(a, [b]);
    await sendText(gid, a, `  ${'가'.repeat(101)}  `);
    await sendText(gid, a, '나'.repeat(100));
    const rows = await db.outbox({ groupId: gid });
    expect(rows.map((r) => r.body)).toEqual([`엄마: ${'가'.repeat(100)}…`, `엄마: ${'나'.repeat(100)}`]);
  });

  it('CHAT-R8: 미리보기는 줄바꿈·탭을 공백 하나로 바꾸고 앞뒤 공백을 지움', async () => {
    const a = await onboarded('엄마');
    const b = await onboarded();
    const gid = await db.seedGroup(a, [b]);
    await sendText(gid, a, '\n\t 첫 줄\n\n둘째\t\t줄\r\n셋 \n');
    // 바꾼 뒤 105자 → 100자(99자 + 공백) + '…'
    await sendText(gid, a, `${'가'.repeat(99)}\n${'나'.repeat(5)}`);
    const rows = await db.outbox({ groupId: gid });
    expect(rows.map((r) => r.body)).toEqual(['엄마: 첫 줄 둘째 줄 셋', `엄마: ${'가'.repeat(99)} …`]);
  });
});

describe('바로 발송과 그룹별 묶음 표시', () => {
  it('CHAT-R11: 메시지마다 서버에서 모아 두지 않고 바로 1건씩 claim됨', async () => {
    const a = await onboarded('엄마');
    const b = await onboarded();
    const gid = await db.seedGroup(a, [b], '우리집');

    await db.setNow('2026-11-23T01:00:00Z');
    await sendText(gid, a, '첫 번째');
    const first = await claim(b);
    expect(first).toHaveLength(1);
    expect(first[0]).toMatchObject({ title: '우리집', body: '엄마: 첫 번째', data: { kind: 'chat', groupId: gid } });

    await db.setNow('2026-11-23T01:00:10Z');
    await sendText(gid, a, '두 번째');
    const second = await claim(b);
    expect(second).toHaveLength(1);
    expect(second[0]!.body).toBe('엄마: 두 번째');
    expect((await db.outbox({ userId: b })).every((r) => r.sent_at !== null)).toBe(true);
  });

  it('CHAT-R11: 쌓여 있던 여러 메시지는 한 번의 claim에 하나씩 따로 나오고 "새 메시지 N개"로 합치지 않음', async () => {
    const a = await onboarded('엄마');
    const b = await onboarded();
    const gid = await db.seedGroup(a, [b], '우리집');
    await db.setNow('2026-11-23T02:00:00Z');
    await sendText(gid, a, '하나');
    await sendText(gid, a, '둘');
    await sendText(gid, a, '셋');

    const sent = await claim(b);
    expect(sent.map((r) => r.body)).toEqual(['엄마: 하나', '엄마: 둘', '엄마: 셋']);
    expect(sent.every((r) => r.outbox_ids.length === 1)).toBe(true);
  });

  it('CHAT-R11: 같은 그룹의 채팅·활동 소식은 같은 thread_id, 그룹이 다르면 다른 thread_id', async () => {
    const a = await onboarded('엄마');
    const b = await onboarded();
    const g1 = await db.seedGroup(a, [b], '집');
    const g2 = await db.seedGroup(a, [b], '친구');
    await db.setNow('2026-11-23T03:00:00Z');
    await sendText(g1, a, '집 1');
    await sendText(g1, a, '집 2');
    await sendText(g2, a, '친구 1');
    const cid = await makeChallenge(db, a, { group_id: g1 });
    await recordAt(db, a, cid, kst('2026-11-23 10:00'));

    const sent = await claim(b);
    const threadOf = (title: string) => [...new Set(sent.filter((r) => r.title === title).map((r) => r.thread_id))];
    expect(threadOf('집')).toEqual([`group:${g1}`]);
    expect(threadOf('친구')).toEqual([`group:${g2}`]);
    expect(
      sent
        .filter((r) => r.title === '집')
        .map((r) => r.data.kind)
        .sort(),
    ).toEqual(['activity', 'chat', 'chat']);
  });

  it('CHAT-R11: 두 번 연달아 claim 해도 같은 행은 한 번만 나옴', async () => {
    const a = await onboarded();
    const b = await onboarded();
    const c = await onboarded();
    const gid = await db.seedGroup(a, [b, c]);
    await db.setNow('2026-11-23T04:00:00Z');
    await sendText(gid, a, '안녕');

    const first = await claim();
    const second = await claim();
    const mine = (rows: Claimed[]) => rows.filter((r) => r.user_id === b || r.user_id === c);
    expect(mine(first)).toHaveLength(2);
    expect(mine(second)).toEqual([]);
    const ids = first.flatMap((r) => r.outbox_ids);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('CHAT-R11: claim_push_batch는 for update skip locked로 행을 잡는다', async () => {
    const def = await db.admin.query<{ src: string }>(
      `select pg_get_functiondef('public.claim_push_batch()'::regprocedure) as src`,
    );
    expect(def.rows[0]!.src).toMatch(/for update skip locked/i);
  });

  it('CHAT-R11: unclaim 후 다음 claim에 다시 나옴', async () => {
    const a = await onboarded();
    const b = await onboarded();
    const gid = await db.seedGroup(a, [b]);
    await db.setNow('2026-11-23T05:00:00Z');
    await sendText(gid, a, '다시');
    const first = await claim(b);
    expect(first).toHaveLength(1);

    await db.asService((q) => q.query('select public.unclaim_push($1::bigint[])', [first[0]!.outbox_ids]));
    const again = await claim(b);
    expect(again).toHaveLength(1);
    expect(again[0]!.outbox_ids).toEqual(first[0]!.outbox_ids);
  });

  it('REC-R17: media_expiring 행은 thread_id 없이 chat 행과 함께 바로 claim됨', async () => {
    const a = await onboarded();
    const b = await onboarded();
    const gid = await db.seedGroup(a, [b]);
    await db.setNow('2026-11-23T07:00:00Z');
    await sendText(gid, a, '하나');
    await db.admin.query(
      `insert into public.push_outbox (user_id, group_id, kind, title, body, data)
       values ($1, null, 'media_expiring', '부팅', '영상 1개가 곧 사라져요. 필요하면 저장해 주세요',
               '{"kind":"media_expiring","dayKey":"2025-12-22"}'::jsonb)`,
      [b],
    );
    const sent = await claim(b);
    expect(sent.map((r) => [r.data.kind, r.thread_id])).toEqual([
      ['chat', `group:${gid}`],
      ['media_expiring', null],
    ]);
  });

  it('CHAT-R11: 보낸 지 1일 지난 행은 claim 때 지워짐', async () => {
    const a = await onboarded();
    const b = await onboarded();
    const gid = await db.seedGroup(a, [b]);
    await db.setNow('2026-11-23T06:00:00Z');
    await sendText(gid, a, '오래된 것');
    await claim(b);
    await db.setNow('2026-11-24T06:00:01Z');
    await claim(b);
    expect(await db.outbox({ userId: b })).toEqual([]);
  });
});

describe('재시도와 상한(#87, ADR-0029)', () => {
  type Retry = { outbox_ids: number[]; target_tokens: string[] | null };
  const claimTargets = async (userId: string): Promise<Retry[]> =>
    db.asService(async (q) => {
      const r = await q.query<Retry & { user_id: string }>(
        'select user_id::text as user_id, outbox_ids::int[] as outbox_ids, target_tokens from public.claim_push_batch()',
      );
      return r.rows
        .filter((x) => x.user_id === userId)
        .map(({ outbox_ids, target_tokens }) => ({ outbox_ids, target_tokens }));
    });
  const unclaim = (ids: number[]) => db.asService((q) => q.query('select public.unclaim_push($1::bigint[])', [ids]));
  const retryDevices = (ids: number[], tokens: string[]) =>
    db.asService((q) => q.query('select public.retry_push_devices($1::bigint[], $2::text[])', [ids, tokens]));
  const state = async (id: number) =>
    (
      await db.admin.query<{ attempts: number; sent_at: string | null; target_tokens: string[] | null }>(
        'select attempts, sent_at::text as sent_at, target_tokens from public.push_outbox where id = $1',
        [id],
      )
    ).rows[0];

  it('CHAT-R8: 티켓 일시 오류는 그 기기만 다시 보냄(retry_push_devices 후 그 토큰만 담겨 다시 나옴)', async () => {
    const a = await onboarded();
    const b = await onboarded();
    const gid = await db.seedGroup(a, [b]);
    await db.setNow('2026-11-23T05:00:00Z');
    await sendText(gid, a, '태블릿만');
    const first = await claimTargets(b);
    expect(first).toEqual([{ outbox_ids: [expect.any(Number)], target_tokens: null }]);
    const id = first[0]!.outbox_ids[0]!;

    await retryDevices([id], ['ExponentPushToken[b-tablet]']);
    expect(await claimTargets(b)).toEqual([{ outbox_ids: [id], target_tokens: ['ExponentPushToken[b-tablet]'] }]);
  });

  it('CHAT-R8: 다른 기기에는 다시 보내지 않음(행마다 자기 기기만, 묶음 되돌리기도 대상 기기를 유지)', async () => {
    const a = await onboarded();
    const b = await onboarded();
    const gid = await db.seedGroup(a, [b]);
    await db.setNow('2026-11-23T05:00:00Z');
    await sendText(gid, a, '하나');
    await sendText(gid, a, '둘');
    const [r1, r2] = (await claimTargets(b)).map((r) => r.outbox_ids[0]!);
    await retryDevices([r1!, r1!, r2!], ['T[1]', 'T[2]', 'T[3]']);

    const again = await claimTargets(b);
    expect(again.map((r) => [r.outbox_ids[0], [...(r.target_tokens ?? [])].sort()])).toEqual([
      [r1, ['T[1]', 'T[2]']],
      [r2, ['T[3]']],
    ]);
    // 다시 보낼 때 Expo가 통째로 실패해 unclaim_push로 되돌려도 대상 기기는 그대로다(받은 기기에 또 가지 않음)
    await unclaim([r1!]);
    const third = await claimTargets(b);
    expect(third).toHaveLength(1);
    expect([...(third[0]!.target_tokens ?? [])].sort()).toEqual(['T[1]', 'T[2]']);
  });

  it('CHAT-R8: attempts 10번 넘으면 포기하고 sent_at을 찍음', async () => {
    const a = await onboarded();
    const b = await onboarded();
    const gid = await db.seedGroup(a, [b]);
    await db.setNow('2026-11-23T05:00:00Z');
    await sendText(gid, a, 'Expo 장애');
    let id = 0;
    for (let n = 1; n <= 10; n++) {
      const got = await claimTargets(b);
      expect(got).toHaveLength(1);
      id = got[0]!.outbox_ids[0]!;
      expect((await state(id))!.attempts).toBe(n);
      // 홀수 번은 묶음 실패(unclaim_push), 짝수 번은 티켓 일시 오류(retry_push_devices)로 되돌린다
      if (n % 2 === 1) await unclaim([id]);
      else await retryDevices([id], ['T[b]']);
    }
    // 10번째 시도까지 실패하면 되돌리지 않는다. sent_at이 찍힌 채 남고 다시 나오지 않는다
    expect(await claimTargets(b)).toEqual([]);
    const s = (await state(id))!;
    expect(s.attempts).toBe(10);
    expect(s.sent_at).not.toBeNull();
    // 포기한 뒤에 늦게 온 되돌리기도 무시된다
    await unclaim([id]);
    await retryDevices([id], ['T[b]']);
    expect((await state(id))!.sent_at).not.toBeNull();
    expect(await claimTargets(b)).toEqual([]);
  });

  it('CHAT-R8: 포기한 행은 기존 정리 규칙으로 지워짐(보통 1일, media_expiring 40일)', async () => {
    const a = await onboarded();
    const b = await onboarded();
    const gid = await db.seedGroup(a, [b]);
    await db.setNow('2026-11-23T05:00:00Z');
    await sendText(gid, a, '포기할 채팅');
    await db.admin.query(
      `insert into public.push_outbox (user_id, group_id, kind, title, body, data)
       values ($1, null, 'media_expiring', '부팅', '영상 1개가 곧 사라져요. 필요하면 저장해 주세요',
               '{"kind":"media_expiring","dayKey":"2025-12-22"}'::jsonb)`,
      [b],
    );
    for (let n = 1; n <= 10; n++) {
      const ids = (await claimTargets(b)).flatMap((r) => r.outbox_ids);
      expect(ids).toHaveLength(2);
      await unclaim(ids);
    }
    expect((await db.outbox({ userId: b })).every((r) => r.sent_at !== null)).toBe(true);

    await db.setNow('2026-11-24T05:00:01Z');
    await claimTargets(b);
    expect((await db.outbox({ userId: b })).map((r) => r.kind)).toEqual(['media_expiring']);

    await db.setNow('2027-01-02T05:00:01Z');
    await claimTargets(b);
    expect(await db.outbox({ userId: b })).toEqual([]);
  });

  it('AUTH-R10: authenticated·anon은 retry_push_devices 실행 권한 없음(42501)', async () => {
    const a = await onboarded();
    expect(
      await pgErrorCode(db.as(a, (q) => q.query(`select public.retry_push_devices('{1}'::bigint[], '{x}'::text[])`))),
    ).toBe('42501');
    expect(
      await pgErrorCode(
        db.as(null, (q) => q.query(`select public.retry_push_devices('{1}'::bigint[], '{x}'::text[])`)),
      ),
    ).toBe('42501');
  });
});

describe('권한', () => {
  it('AUTH-R10: authenticated는 push_outbox select·claim_push_batch 실행 권한 없음(42501)', async () => {
    const a = await onboarded();
    const b = await onboarded();
    const gid = await db.seedGroup(a, [b]);
    await sendText(gid, a, '비밀');
    // 표 권한 자체를 회수해서 0행이 아니라 권한 오류(42501)로 막힌다(더 강한 차단).
    for (const uid of [a, b]) {
      expect(await pgErrorCode(db.as(uid, (q) => q.query('select * from public.push_outbox')))).toBe('42501');
      expect(await pgErrorCode(db.as(uid, (q) => q.query('select * from public.claim_push_batch()')))).toBe('42501');
      expect(await pgErrorCode(db.as(uid, (q) => q.query(`select public.unclaim_push('{1}'::bigint[])`)))).toBe(
        '42501',
      );
      expect(await pgErrorCode(db.as(uid, (q) => q.query('select public.kick_send_push()')))).toBe('42501');
    }
    expect(await pgErrorCode(db.as(null, (q) => q.query('select * from public.push_outbox')))).toBe('42501');
    expect(await pgErrorCode(db.as(null, (q) => q.query('select * from public.claim_push_batch()')))).toBe('42501');
  });

  it('CHAT-R8: PGlite에서 kick_send_push는 오류 없이 아무것도 안 함', async () => {
    await db.asService((q) => q.query('select public.kick_send_push()'));
    await db.admin.query('select public.kick_send_push()');
  });
});
