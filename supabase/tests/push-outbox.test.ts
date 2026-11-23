/**
 * push_outbox 대상 계산과 1분 묶음(03-chat). 채팅 쓰기 정책(M2 Task 2)이 아직 없으므로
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

type Claimed = { user_id: string; title: string; body: string; data: Record<string, unknown>; outbox_ids: number[] };

async function claim(userId?: string): Promise<Claimed[]> {
  const rows = await db.asService(async (q) => {
    const r = await q.query<Claimed>(
      'select user_id::text as user_id, title, body, data, outbox_ids::int[] as outbox_ids from public.claim_push_batch()',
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

  it('CHAT-R10: chat_muted 멤버는 chat·activity 행 없음', async () => {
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
    expect(rows.filter((r) => r.user_id === c)).toEqual([]);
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

describe('1분 묶음', () => {
  it("CHAT-R11: 첫 메시지는 바로 claim됨, 30초 뒤 두 메시지는 claim되지 않고 1분 뒤 '새 메시지 2개' 1건", async () => {
    const a = await onboarded('엄마');
    const b = await onboarded();
    const gid = await db.seedGroup(a, [b], '우리집');

    await db.setNow('2026-11-23T01:00:00Z');
    await sendText(gid, a, '첫 번째');
    const first = await claim(b);
    expect(first).toHaveLength(1);
    expect(first[0]).toMatchObject({ title: '우리집', body: '엄마: 첫 번째', data: { kind: 'chat', groupId: gid } });

    await db.setNow('2026-11-23T01:00:30Z');
    await sendText(gid, a, '두 번째');
    await sendText(gid, a, '세 번째');
    expect(await claim(b)).toEqual([]);

    await db.setNow('2026-11-23T01:01:00Z');
    const batch = await claim(b);
    expect(batch).toHaveLength(1);
    expect(batch[0]).toMatchObject({ title: '우리집', body: '새 메시지 2개', data: { kind: 'chat', groupId: gid } });
    expect(batch[0]!.outbox_ids).toHaveLength(2);
    expect((await db.outbox({ userId: b })).every((r) => r.sent_at !== null)).toBe(true);
  });

  it('CHAT-R11: 묶음 뒤 1분 안의 새 메시지는 다시 기다림', async () => {
    const a = await onboarded();
    const b = await onboarded();
    const gid = await db.seedGroup(a, [b]);

    await db.setNow('2026-11-23T02:00:00Z');
    await sendText(gid, a, '하나');
    expect(await claim(b)).toHaveLength(1);

    await db.setNow('2026-11-23T02:00:59Z');
    await sendText(gid, a, '둘');
    expect(await claim(b)).toEqual([]);

    await db.setNow('2026-11-23T02:01:00Z');
    const sent = await claim(b);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.body).toMatch(/: 둘$/);

    await db.setNow('2026-11-23T02:01:30Z');
    await sendText(gid, a, '셋');
    expect(await claim(b)).toEqual([]);
    await db.setNow('2026-11-23T02:02:00Z');
    expect(await claim(b)).toHaveLength(1);
  });

  it('CHAT-R11: 그룹이 다르면 따로 묶음', async () => {
    const a = await onboarded();
    const b = await onboarded();
    const g1 = await db.seedGroup(a, [b], '집');
    const g2 = await db.seedGroup(a, [b], '친구');

    await db.setNow('2026-11-23T03:00:00Z');
    await sendText(g1, a, '집 1');
    await sendText(g2, a, '친구 1');
    const sent = await claim(b);
    expect(sent.map((r) => r.title).sort()).toEqual(['집', '친구']);

    await db.setNow('2026-11-23T03:00:10Z');
    await sendText(g1, a, '집 2');
    await sendText(g1, a, '집 3');
    await sendText(g2, a, '친구 2');
    expect(await claim(b)).toEqual([]);

    await db.setNow('2026-11-23T03:01:00Z');
    const batch = await claim(b);
    expect(batch.map((r) => `${r.title}/${r.body}`).sort()).toEqual([
      '집/새 메시지 2개',
      expect.stringMatching(/^친구\//),
    ]);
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

  it('REC-R17: media_expiring 행은 대기 중인 chat 행과 관계없이 1분 규칙 없이 바로 claim됨', async () => {
    const a = await onboarded();
    const b = await onboarded();
    const gid = await db.seedGroup(a, [b]);
    await db.setNow('2026-11-23T07:00:00Z');
    await sendText(gid, a, '하나');
    expect(await claim(b)).toHaveLength(1);

    await db.setNow('2026-11-23T07:00:10Z');
    await sendText(gid, a, '둘'); // 1분이 안 돼 기다리는 chat 행
    await db.admin.query(
      `insert into public.push_outbox (user_id, group_id, kind, title, body, data)
       values ($1, null, 'media_expiring', '부팅', '영상 1개가 곧 사라져요. 필요하면 저장해 주세요',
               '{"kind":"media_expiring","dayKey":"2025-12-22"}'::jsonb)`,
      [b],
    );
    const sent = await claim(b);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ title: '부팅', data: { kind: 'media_expiring' } });
    const pending = (await db.outbox({ userId: b })).filter((r) => r.sent_at === null);
    expect(pending.map((r) => r.kind)).toEqual(['chat']);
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
