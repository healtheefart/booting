/**
 * 채팅 답장 대상 칸(03-chat, M7 Task 9). CHAT-R19
 * messages.reply_to_message_id / reply_to_record_id / reply_kind.
 * 답장은 글 메시지만, 대상은 같은 방 메시지·기록 하나, 원래 것이 지워지면 칸만 null이 되고 reply_kind는 남는다.
 */
import { randomUUID } from 'node:crypto';

import { createTestDb, pgErrorCode, type TestDb } from './helpers/db';
import { acceptInvite, addMember, kst, makeChallenge, makeGroup, makeInvite } from './helpers/fixtures';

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

type Reply = { kind: 'message' | 'record' | null; messageId?: string | null; recordId?: string | null };

/** uid 본인 권한으로 글 메시지를 넣는다(답장 칸 선택). 새 메시지 id를 돌려준다 */
async function sendText(uid: string, groupId: string, reply?: Reply): Promise<string> {
  const id = randomUUID();
  await db.as(uid, (q) =>
    q.query(
      `insert into public.messages (id, group_id, sender_id, type, body, reply_kind, reply_to_message_id, reply_to_record_id)
       values ($1, $2, $3, 'text', '답장이에요', $4, $5, $6)`,
      [id, groupId, uid, reply?.kind ?? null, reply?.messageId ?? null, reply?.recordId ?? null],
    ),
  );
  return id;
}

async function replyRow(id: string) {
  const r = await db.admin.query<{
    reply_kind: string | null;
    reply_to_message_id: string | null;
    reply_to_record_id: string | null;
  }>(`select reply_kind, reply_to_message_id, reply_to_record_id from public.messages where id = $1`, [id]);
  return r.rows[0];
}

/** 그룹 하나(방장·멤버)와 그 그룹 챌린지, 멤버가 남긴 기록 하나 */
async function setup(name = '우리집') {
  await db.setNow(kst('2026-11-20 12:00'));
  const owner = await db.createUser({ onboarded: true });
  const gid = await makeGroup(db, owner, name);
  const cid = await makeChallenge(db, owner, { group_id: gid });
  const m = await addMember(db, gid, owner);
  await db.as(m, (q) => q.query('select public.join_challenge($1)', [cid]));
  await db.setNow(kst('2026-11-21 09:01'));
  const recordId = await db.insertRecord(m, cid, { capturedAt: kst('2026-11-21 09:00') });
  const messageId = await sendText(m, gid);
  return { owner, gid, cid, m, recordId, messageId };
}

describe('답장 대상 칸', () => {
  it('CHAT-R19: 같은 방 메시지·기록에 답장 INSERT 허용', async () => {
    const { owner, gid, recordId, messageId } = await setup();
    const toMsg = await sendText(owner, gid, { kind: 'message', messageId });
    const toRec = await sendText(owner, gid, { kind: 'record', recordId });
    expect(await replyRow(toMsg)).toEqual({
      reply_kind: 'message',
      reply_to_message_id: messageId,
      reply_to_record_id: null,
    });
    expect(await replyRow(toRec)).toEqual({
      reply_kind: 'record',
      reply_to_message_id: null,
      reply_to_record_id: recordId,
    });
    // 답장에 다시 답장할 수 있다
    const again = await sendText(owner, gid, { kind: 'message', messageId: toMsg });
    expect((await replyRow(again))?.reply_to_message_id).toBe(toMsg);
  });

  it('CHAT-R19: 다른 그룹 메시지·기록을 대상으로 하면 거부', async () => {
    const mine = await setup();
    const other = await setup('남의집');
    // 두 그룹에 다 속한 사람도 다른 방 것으로는 답장할 수 없다
    const both = await addMember(db, other.gid, other.owner);
    await acceptInvite(db, both, await makeInvite(db, mine.owner, mine.gid));
    const myGid = mine.gid;

    expect(await pgErrorCode(sendText(both, myGid, { kind: 'message', messageId: other.messageId }))).toBe('P0001');
    expect(await pgErrorCode(sendText(both, myGid, { kind: 'record', recordId: other.recordId }))).toBe('P0001');
    // 없는 대상도 거부한다
    expect(await pgErrorCode(sendText(mine.owner, myGid, { kind: 'message', messageId: randomUUID() }))).toBeDefined();
    expect(await pgErrorCode(sendText(mine.owner, myGid, { kind: 'record', recordId: randomUUID() }))).toBeDefined();
    // reply_kind와 칸이 맞지 않으면 거부한다
    expect(await pgErrorCode(sendText(mine.owner, myGid, { kind: 'record', messageId: mine.messageId }))).toBe('P0001');
    expect(await pgErrorCode(sendText(mine.owner, myGid, { kind: 'message', recordId: mine.recordId }))).toBe('P0001');
    expect(await pgErrorCode(sendText(mine.owner, myGid, { kind: null, messageId: mine.messageId }))).toBe('P0001');
    expect(await pgErrorCode(sendText(mine.owner, myGid, { kind: 'message' }))).toBe('P0001');

    const n = await db.admin.query<{ n: number }>(
      `select count(*)::int as n from public.messages where group_id = $1 and reply_kind is not null`,
      [myGid],
    );
    expect(n.rows[0]!.n).toBe(0);
  });

  it('CHAT-R19: 그룹 밖 사용자가 답장을 넣으면 대상이 있든 없든 같은 거부', async () => {
    const { gid, recordId, messageId } = await setup();
    const outsider = await db.createUser({ onboarded: true });
    await makeGroup(db, outsider, '남의 집');
    const codes = [
      await pgErrorCode(sendText(outsider, gid, { kind: 'message', messageId })),
      await pgErrorCode(sendText(outsider, gid, { kind: 'message', messageId: randomUUID() })),
      await pgErrorCode(sendText(outsider, gid, { kind: 'record', recordId })),
      await pgErrorCode(sendText(outsider, gid, { kind: 'record', recordId: randomUUID() })),
    ];
    expect(codes).toEqual(['P0001', 'P0001', 'P0001', 'P0001']);
  });

  it('CHAT-R19: image·system 메시지는 답장이 될 수 없음', async () => {
    const { owner, gid, messageId } = await setup();
    const id = randomUUID();
    const image = db.as(owner, (q) =>
      q.query(
        `insert into public.messages (id, group_id, sender_id, type, image_path, reply_kind, reply_to_message_id)
         values ($1, $2, $3, 'image', $4, 'message', $5)`,
        [id, gid, owner, `${gid}/${id}.jpg`, messageId],
      ),
    );
    expect(['42501', '23514']).toContain(await pgErrorCode(image));
    // system 메시지(서버만 넣음)도 답장 칸을 가질 수 없다
    const system = db.admin.query(
      `insert into public.messages (group_id, type, system_kind, body, reply_kind, reply_to_message_id)
       values ($1, 'system', 'activity', '활동', 'message', $2)`,
      [gid, messageId],
    );
    expect(await pgErrorCode(system)).toBe('23514');
  });

  it('CHAT-R19: 대상 두 개를 함께 넣으면 거부', async () => {
    const { owner, gid, recordId, messageId } = await setup();
    for (const kind of ['message', 'record'] as const) {
      const code = await pgErrorCode(sendText(owner, gid, { kind, messageId, recordId }));
      expect(['23514', 'P0001']).toContain(code);
    }
  });

  it('CHAT-R19: 원래 메시지·기록을 지우면 칸은 null이고 reply_kind는 남음', async () => {
    const { owner, gid, m, recordId, messageId } = await setup();
    const toMsg = await sendText(owner, gid, { kind: 'message', messageId });
    const toRec = await sendText(owner, gid, { kind: 'record', recordId });

    await db.admin.query(`delete from public.messages where id = $1`, [messageId]);
    // 기록은 본인이 지우기 기능으로 지운다
    await db.as(m, (q) => q.query('select public.delete_record($1)', [recordId]));

    expect(await replyRow(toMsg)).toEqual({
      reply_kind: 'message',
      reply_to_message_id: null,
      reply_to_record_id: null,
    });
    expect(await replyRow(toRec)).toEqual({
      reply_kind: 'record',
      reply_to_message_id: null,
      reply_to_record_id: null,
    });
  });

  it('CHAT-R19: 답장 칸은 저장 뒤 바꿀 수 없음', async () => {
    const { owner, gid, recordId, messageId } = await setup();
    const plain = await sendText(owner, gid);
    const toMsg = await sendText(owner, gid, { kind: 'message', messageId });

    // 사용자는 messages를 고칠 수 없다(update 정책 없음: 오류 또는 0행)
    const userUpdate = await db
      .as(owner, (q) =>
        q.query(`update public.messages set reply_kind = 'message', reply_to_message_id = $2 where id = $1`, [
          plain,
          messageId,
        ]),
      )
      .then(
        (r) => r.affectedRows ?? 0,
        () => 0,
      );
    expect(userUpdate).toBe(0);
    // 서버 함수(슈퍼유저)로도 답장 칸은 바뀌지 않는다
    expect(
      await pgErrorCode(
        db.admin.query(`update public.messages set reply_kind = 'message', reply_to_message_id = $2 where id = $1`, [
          plain,
          messageId,
        ]),
      ),
    ).toBe('P0001');
    expect(
      await pgErrorCode(
        db.admin.query(
          `update public.messages set reply_kind = 'record', reply_to_message_id = null, reply_to_record_id = $2 where id = $1`,
          [toMsg, recordId],
        ),
      ),
    ).toBe('P0001');
    expect(
      await pgErrorCode(
        db.admin.query(`update public.messages set reply_to_message_id = $2 where id = $1`, [toMsg, plain]),
      ),
    ).toBe('P0001');
    // 답장 칸이 아닌 칸(탈퇴 익명화)은 그대로 고칠 수 있다
    await db.admin.query(`update public.messages set sender_id = null, author_deleted = true where id = $1`, [toMsg]);
    expect(await replyRow(toMsg)).toEqual({
      reply_kind: 'message',
      reply_to_message_id: messageId,
      reply_to_record_id: null,
    });
    expect(await replyRow(plain)).toEqual({ reply_kind: null, reply_to_message_id: null, reply_to_record_id: null });
  });

  it('CHAT-R19: 작성자가 탈퇴해도(delete_account_data) 답장 행과 답장 칸은 그대로 남음', async () => {
    const { owner, gid, recordId, messageId } = await setup();
    const writer = await addMember(db, gid, owner);
    const toMsg = await sendText(writer, gid, { kind: 'message', messageId });
    const toRec = await sendText(writer, gid, { kind: 'record', recordId });

    await db.asService((q) => q.query('select public.delete_account_data($1)', [writer]));

    const rows = await db.admin.query<{ id: string; sender_id: string | null; author_deleted: boolean }>(
      `select id, sender_id, author_deleted from public.messages where id = any($1::uuid[]) order by id`,
      [[toMsg, toRec]],
    );
    expect(rows.rows).toHaveLength(2);
    expect(rows.rows.every((r) => r.sender_id === null && r.author_deleted)).toBe(true);
    expect(await replyRow(toMsg)).toEqual({
      reply_kind: 'message',
      reply_to_message_id: messageId,
      reply_to_record_id: null,
    });
    expect(await replyRow(toRec)).toEqual({
      reply_kind: 'record',
      reply_to_message_id: null,
      reply_to_record_id: recordId,
    });
  });

  it('CHAT-R19: 다른 그룹 사용자는 답장 행을 못 읽음(기존 RLS)', async () => {
    const { owner, gid, messageId } = await setup();
    const toMsg = await sendText(owner, gid, { kind: 'message', messageId });
    const outsider = await db.createUser({ onboarded: true });
    await makeGroup(db, outsider, '남의 집');
    const read = (uid: string | null, table: string) =>
      db.as(uid, (q) => q.query(`select reply_kind, reply_to_message_id from public.${table} where id = $1`, [toMsg]));

    expect((await read(owner, 'messages')).rows).toEqual([{ reply_kind: 'message', reply_to_message_id: messageId }]);
    expect((await read(owner, 'chat_messages')).rows).toEqual([
      { reply_kind: 'message', reply_to_message_id: messageId },
    ]);
    expect((await read(outsider, 'messages')).rows).toEqual([]);
    expect((await read(outsider, 'chat_messages')).rows).toEqual([]);
  });
});
