import { randomUUID } from 'node:crypto';

import { createTestDb, expectPgError, pgErrorCode, type TestDb } from './helpers/db';
import { addMember, kst, makeGroup } from './helpers/fixtures';

// 쪽지(12-notes NOTE-R1~R12, CHAT-R16, SOC-R13). M8 Task 7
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

const NOW = kst('2026-12-08 12:00');
const HOUR = 3_600_000;
const at = (base: string, ms: number) => new Date(Date.parse(base) + ms).toISOString();

type SendResult = { sent: string[]; skipped: { user_id: string; reason: string }[] };

const sendNote = (uid: string, room: string, body: string, recipients: string[] | null = null) =>
  db.as(uid, async (q) => {
    const r = await q.query<{ res: SendResult }>('select public.send_note($1, $2, $3::uuid[]) as res', [
      room,
      body,
      recipients,
    ]);
    return r.rows[0]!.res;
  });

type NoteRow = { id: string; room_id: string; audience: string; message_id: string | null; body: string };
const notesOf = async (sender: string) =>
  (
    await db.admin.query<NoteRow>(
      `select id::text as id, room_id::text as room_id, audience, message_id::text as message_id, body
         from public.notes where sender_id = $1 order by created_at, id`,
      [sender],
    )
  ).rows;

const recipientsOf = async (noteId: string) =>
  (
    await db.admin.query<{ recipient_id: string }>(
      'select recipient_id::text as recipient_id from public.note_recipients where note_id = $1 order by recipient_id',
      [noteId],
    )
  ).rows.map((r) => r.recipient_id);

const replyPath = (room: string, noteId: string, uid: string, clientId: string) =>
  `${room}/notes/${noteId}/${uid}-${clientId}.mp4`;

type ReplyOpts = { clientId?: string; capturedAt?: string; memo?: string | null; videoPath?: string };
const reply = (uid: string, noteId: string, room: string, opts: ReplyOpts = {}) => {
  const clientId = opts.clientId ?? randomUUID();
  return db.as(uid, async (q) => {
    const r = await q.query<{ id: string }>('select public.submit_note_reply($1, $2, $3, $4, $5)::text as id', [
      noteId,
      clientId,
      opts.videoPath ?? replyPath(room, noteId, uid, clientId),
      opts.memo ?? null,
      opts.capturedAt ?? at(NOW, 60_000),
    ]);
    return r.rows[0]!.id;
  });
};

const count = async (sql: string, params: unknown[] = []) =>
  (await db.admin.query<{ n: number }>(`select count(*)::int as n from ${sql}`, params)).rows[0]!.n;

const block = (uid: string, other: string) => db.as(uid, (q) => q.query('select public.block_user($1)', [other]));
const leave = (uid: string, gid: string) => db.as(uid, (q) => q.query('select public.leave_group($1)', [gid]));

const directRoom = async (a: string, b: string) =>
  (
    await db.admin.query<{ id: string }>(
      `select group_id::text as id from public.direct_rooms
        where user_low = least($1::uuid, $2::uuid) and user_high = greatest($1::uuid, $2::uuid) and closed_at is null`,
      [a, b],
    )
  ).rows[0]?.id;

/** a(보낸 사람)·b·c가 있는 그룹 */
async function trio() {
  await db.setNow(NOW);
  const a = await db.createUser({ nickname: '가람', onboarded: true });
  const gid = await makeGroup(db, a, '우리집');
  const b = await addMember(db, gid, a, '나래');
  const c = await addMember(db, gid, a, '다솜');
  await db.setNow(NOW);
  return { a, b, c, gid };
}

describe('쪽지 보내기(NOTE-R1, R2, R3)', () => {
  it('NOTE-R1: 전체 쪽지는 보내는 순간 현재 멤버(본인 제외) 모두가 받는 사람', async () => {
    const { a, b, c, gid } = await trio();
    const d = await addMember(db, gid, a);
    await leave(d, gid);
    await db.setNow(NOW);
    const res = await sendNote(a, gid, '  지금 뭐해요?  ');
    expect([...res.sent].sort()).toEqual([b, c].sort());
    expect(res.skipped).toEqual([]);
    const [note] = await notesOf(a);
    expect(note).toMatchObject({ room_id: gid, audience: 'all', body: '지금 뭐해요?' });
    expect(await recipientsOf(note!.id)).toEqual([b, c].sort());
  });

  it('NOTE-R1: 방 멤버가 아닌 받는 사람·본인은 거부', async () => {
    const { a, b, gid } = await trio();
    const stranger = await db.createUser({ onboarded: true });
    await expectPgError(sendNote(a, gid, '안녕', [stranger]), 'invalid_recipients');
    await expectPgError(sendNote(a, gid, '안녕', [a]), 'invalid_recipients');
    await expectPgError(sendNote(a, gid, '안녕', []), 'invalid_recipients');
    await expectPgError(sendNote(a, gid, '안녕', [b, b]), 'invalid_recipients');
    expect(await count('public.notes where sender_id = $1', [a])).toBe(0);
  });

  it('NOTE-R1: 방 멤버가 아닌 사람이 보낸 쪽지는 거부되고 push_outbox 행이 없다', async () => {
    const { a, b, gid } = await trio();
    const stranger = await db.createUser({ onboarded: true });
    await expectPgError(sendNote(stranger, gid, '안녕', [b]), 'not_member');
    await expectPgError(sendNote(stranger, gid, '안녕'), 'not_member');
    // 나간 사람도 보낼 수 없다
    await leave(b, gid);
    await expectPgError(sendNote(b, gid, '안녕'), 'not_member');
    expect(await count('public.notes where room_id = $1', [gid])).toBe(0);
    expect(await count('public.push_outbox where group_id = $1', [gid])).toBe(0);
    expect(await count('public.notes where sender_id = $1', [a])).toBe(0);
  });

  it('NOTE-R1: 닫힌 1대1 방에서는 보낼 수 없고 그 방 쪽지에 답할 수 없다', async () => {
    const { a, b } = await trio();
    const room = await db.as(a, async (q) => {
      const r = await q.query<{ id: string }>('select public.ensure_direct_room($1)::text as id', [b]);
      return r.rows[0]!.id;
    });
    await sendNote(b, room, '잘 지내?');
    const [note] = await notesOf(b);
    await leave(b, room);
    await expectPgError(sendNote(a, room, '어디 갔어?'), 'direct_closed');
    await expectPgError(reply(a, note!.id, room), 'note_unavailable');
  });

  it('NOTE-R2: 전체 쪽지는 그룹 채팅에 note 메시지 1건', async () => {
    const { a, gid } = await trio();
    await sendNote(a, gid, '지금 뭐해요?');
    const [note] = await notesOf(a);
    const m = await db.admin.query<{ id: string; type: string; sender_id: string; note_id: string }>(
      `select id::text as id, type, sender_id::text as sender_id, note_id::text as note_id
         from public.messages where group_id = $1 and type = 'note'`,
      [gid],
    );
    expect(m.rows).toEqual([{ id: note!.message_id, type: 'note', sender_id: a, note_id: note!.id }]);
  });

  it('NOTE-R2: 일부 쪽지는 받는 사람마다 1대1 방에 1건(방이 없으면 만듦)', async () => {
    const { a, b, c, gid } = await trio();
    const existing = await db.as(a, async (q) => {
      const r = await q.query<{ id: string }>('select public.ensure_direct_room($1)::text as id', [b]);
      return r.rows[0]!.id;
    });
    const res = await sendNote(a, gid, '밥 먹었어?', [b, c]);
    expect([...res.sent].sort()).toEqual([b, c].sort());
    const roomC = await directRoom(a, c);
    expect(roomC).toBeDefined();
    const notes = await notesOf(a);
    expect(notes.map((n) => [n.room_id, n.audience]).sort()).toEqual(
      [
        [existing, 'some'],
        [roomC, 'some'],
      ].sort(),
    );
    for (const n of notes) {
      expect(
        await count(`public.messages where group_id = $1 and type = 'note' and note_id = $2`, [n.room_id, n.id]),
      ).toBe(1);
    }
    expect(await recipientsOf(notes.find((n) => n.room_id === existing)!.id)).toEqual([b]);
    expect(await count(`public.messages where group_id = $1 and type = 'note'`, [gid])).toBe(0);
  });

  it('NOTE-R2: 1대1 방에서 보내면 그 방에 상대가 받는 사람', async () => {
    const { a, b } = await trio();
    const room = await db.as(a, async (q) => {
      const r = await q.query<{ id: string }>('select public.ensure_direct_room($1)::text as id', [b]);
      return r.rows[0]!.id;
    });
    const res = await sendNote(a, room, '잘 자');
    expect(res.sent).toEqual([b]);
    const [note] = await notesOf(a);
    expect(note).toMatchObject({ room_id: room, audience: 'direct' });
    expect(await recipientsOf(note!.id)).toEqual([b]);
  });

  it('NOTE-R3: 51자·공백만 거부', async () => {
    const { a, gid } = await trio();
    await expectPgError(sendNote(a, gid, '가'.repeat(51)), 'invalid_note_body');
    await expectPgError(sendNote(a, gid, '   '), 'invalid_note_body');
    await expectPgError(sendNote(a, gid, '　\t'), 'invalid_note_body');
    const res = await sendNote(a, gid, '가'.repeat(50));
    expect(res.sent).toHaveLength(2);
  });
});

describe('쪽지 푸시(NOTE-R4, CHAT-R16)', () => {
  it('NOTE-R4: notify_note 끈 받는 사람은 push 없음, chat_muted여도 push 있음', async () => {
    const { a, b, c, gid } = await trio();
    await db.as(b, (q) => q.query('select public.set_notify_settings(null, null, false)'));
    await db.as(c, (q) => q.query('select public.set_chat_muted($1, true)', [gid]));
    await sendNote(a, gid, '지금 뭐해요?');
    const [note] = await notesOf(a);
    expect((await db.outbox({ userId: b })).filter((o) => o.kind === 'note')).toEqual([]);
    const forC = (await db.outbox({ userId: c })).filter((o) => o.group_id === gid);
    expect(forC).toHaveLength(1);
    expect(forC[0]).toMatchObject({
      kind: 'note',
      title: '우리집',
      body: '가람님의 쪽지: 지금 뭐해요?',
      message_id: note!.message_id,
      data: { kind: 'note', noteId: note!.id, roomId: gid },
    });
    // 쪽지 메시지 때문에 채팅 푸시를 또 보내지 않는다(CHAT-R16)
    expect((await db.outbox({ groupId: gid })).filter((o) => o.kind === 'chat')).toEqual([]);
  });

  it('CHAT-R16: note 메시지는 받는 쪽 안 읽은 수에 1로 센다', async () => {
    const { a, b, gid } = await trio();
    const unread = () =>
      db.as(b, async (q) => {
        const r = await q.query<{ unread: number }>('select unread from public.unread_counts() where group_id = $1', [
          gid,
        ]);
        return r.rows[0]!.unread;
      });
    const before = await unread();
    await db.setNow(at(NOW, 60_000));
    await sendNote(a, gid, '지금 뭐해요?');
    expect((await unread()) - before).toBe(1);
  });
});

describe('답장(NOTE-R5, R6, R7, R8)', () => {
  it('NOTE-R6: 두 번째 답장 거부', async () => {
    const { a, b, gid } = await trio();
    await sendNote(a, gid, '뭐해?');
    const [note] = await notesOf(a);
    await reply(b, note!.id, gid);
    await expectPgError(reply(b, note!.id, gid), 'note_already_replied');
  });

  it('NOTE-R5: 같은 client_id 답장은 한 번만', async () => {
    const { a, b, gid } = await trio();
    await sendNote(a, gid, '뭐해?');
    const [note] = await notesOf(a);
    const clientId = randomUUID();
    const first = await reply(b, note!.id, gid, { clientId, memo: '  산책 중  ' });
    const again = await reply(b, note!.id, gid, { clientId, memo: '  산책 중  ' });
    expect(again).toBe(first);
    expect(await count(`public.messages where type = 'note_reply' and note_id = $1`, [note!.id])).toBe(1);
    const row = await db.admin.query<{ memo: string; video_path: string; reply_message_id: string }>(
      `select memo, video_path, reply_message_id::text as reply_message_id
         from public.note_recipients where note_id = $1 and recipient_id = $2`,
      [note!.id, b],
    );
    expect(row.rows[0]).toEqual({
      memo: '산책 중',
      video_path: replyPath(gid, note!.id, b, clientId),
      reply_message_id: first,
    });
  });

  it('NOTE-R5: 영상 경로가 규칙과 다르면 거부, 받는 사람이 아니면 거부', async () => {
    const { a, b, c, gid } = await trio();
    await sendNote(a, gid, '뭐해?', [b]);
    const [note] = await notesOf(a);
    const room = note!.room_id;
    await expectPgError(
      reply(b, note!.id, room, { videoPath: `${gid}/notes/${note!.id}/x.mp4` }),
      'invalid_media_path',
    );
    await expectPgError(reply(c, note!.id, room), 'note_not_found');
    await expectPgError(reply(a, note!.id, room), 'note_not_found');
  });

  it('NOTE-R7: 기한 안에 찍고 기한 뒤에 올린 답장은 받는다', async () => {
    const { a, b, gid } = await trio();
    await sendNote(a, gid, '뭐해?');
    const [note] = await notesOf(a);
    await db.setNow(at(NOW, 25 * HOUR));
    const id = await reply(b, note!.id, gid, { capturedAt: at(NOW, 24 * HOUR) });
    // 찍은 시각이 만료 시각과 같아도 받는다(captured_at <= expires_at)
    const row = await db.admin.query<{ captured_at: string; reply_message_id: string; type: string }>(
      `select nr.captured_at::text as captured_at, nr.reply_message_id::text as reply_message_id, m.type
         from public.note_recipients nr join public.messages m on m.id = nr.reply_message_id
        where nr.note_id = $1 and nr.recipient_id = $2`,
      [note!.id, b],
    );
    expect(row.rows).toHaveLength(1);
    expect(row.rows[0]!.reply_message_id).toBe(id);
    expect(row.rows[0]!.type).toBe('note_reply');
    expect(Date.parse(row.rows[0]!.captured_at)).toBe(Date.parse(at(NOW, 24 * HOUR)));
  });

  it('NOTE-R7: 기한 뒤에 찍은 답장은 거부', async () => {
    const { a, b, gid } = await trio();
    await sendNote(a, gid, '뭐해?');
    const [note] = await notesOf(a);
    await db.setNow(at(NOW, 25 * HOUR));
    await expectPgError(reply(b, note!.id, gid, { capturedAt: at(NOW, 24 * HOUR + 60_000) }), 'note_expired');
  });

  it('NOTE-R7: 찍은 지 24시간 넘어 올린 답장은 거부', async () => {
    const { a, b, gid } = await trio();
    await sendNote(a, gid, '뭐해?');
    const [note] = await notesOf(a);
    await db.setNow(at(NOW, 25 * HOUR));
    await expectPgError(reply(b, note!.id, gid, { capturedAt: at(NOW, 60_000) }), 'note_expired');
  });

  it('NOTE-R7: 쪽지보다 앞서 찍었거나 미래에 찍은 답장은 거부', async () => {
    const { a, b, gid } = await trio();
    await sendNote(a, gid, '뭐해?');
    const [note] = await notesOf(a);
    await expectPgError(reply(b, note!.id, gid, { capturedAt: at(NOW, 10 * 60_000) }), 'invalid_captured_at');
    // 기기 시계 오차는 기록과 같이 5분까지 받는다(REC-R13)
    await expectPgError(reply(b, note!.id, gid, { capturedAt: at(NOW, -10 * 60_000) }), 'invalid_captured_at');
    expect(await reply(b, note!.id, gid, { capturedAt: at(NOW, -60_000) })).toBeTruthy();
  });

  it('NOTE-R7: 나간 사람·차단 관계 답장 거부', async () => {
    const { a, b, c, gid } = await trio();
    const d = await addMember(db, gid, a);
    await db.setNow(NOW);
    await sendNote(a, gid, '뭐해?');
    const [note] = await notesOf(a);
    // 받는 사람이 나감
    await leave(c, gid);
    await expectPgError(reply(c, note!.id, gid), 'note_unavailable');
    // 받는 사람이 보낸 사람을 차단
    await block(b, a);
    await expectPgError(reply(b, note!.id, gid), 'note_unavailable');
    // 보낸 사람이 나감
    await leave(a, gid);
    await expectPgError(reply(d, note!.id, gid), 'note_unavailable');
  });

  it('NOTE-R7: 보낸 사람이 받는 사람을 차단해도 답장 거부', async () => {
    const { a, b, gid } = await trio();
    await sendNote(a, gid, '뭐해?');
    const [note] = await notesOf(a);
    await block(a, b);
    await expectPgError(reply(b, note!.id, gid), 'note_unavailable');
  });

  it('NOTE-R8: 답장하면 보낸 사람에게 note_reply push 1건, 전체 쪽지면 나머지 멤버에게 chat push, 보낸 사람은 chat push 없음', async () => {
    const { a, b, c, gid } = await trio();
    const d = await addMember(db, gid, a);
    const e = await addMember(db, gid, a);
    await db.setNow(NOW);
    await db.as(d, (q) => q.query('select public.set_chat_muted($1, true)', [gid]));
    // e는 답할 사람(b)을 차단했다
    await block(e, b);
    await sendNote(a, gid, '뭐해?');
    const [note] = await notesOf(a);
    const msg = await reply(b, note!.id, gid);
    const forA = (await db.outbox({ userId: a })).filter((o) => o.message_id === msg);
    expect(forA).toHaveLength(1);
    expect(forA[0]).toMatchObject({
      kind: 'note_reply',
      title: '우리집',
      body: '나래님이 답장했어요',
      data: { kind: 'note_reply', noteId: note!.id, roomId: gid },
    });
    const forC = (await db.outbox({ userId: c })).filter((o) => o.message_id === msg);
    expect(forC).toHaveLength(1);
    expect(forC[0]).toMatchObject({ kind: 'chat', body: '나래님이 답장했어요', data: { kind: 'chat', groupId: gid } });
    // 채팅 알림을 끈 멤버·답한 사람을 차단한 멤버·답한 사람은 받지 않는다
    expect((await db.outbox({ userId: d })).filter((o) => o.message_id === msg)).toEqual([]);
    expect((await db.outbox({ userId: e })).filter((o) => o.message_id === msg)).toEqual([]);
    expect((await db.outbox({ userId: b })).filter((o) => o.message_id === msg)).toEqual([]);
  });

  it('NOTE-R8: 보낸 사람이 쪽지 알림을 껐으면 답장 push 없음, 일부 쪽지 답장은 다른 멤버에게 push 없음', async () => {
    const { a, b, c, gid } = await trio();
    await db.as(a, (q) => q.query('select public.set_notify_settings(null, null, false)'));
    await sendNote(a, gid, '뭐해?', [b]);
    const [note] = await notesOf(a);
    const msg = await reply(b, note!.id, note!.room_id);
    expect(await count('public.push_outbox where message_id = $1', [msg])).toBe(0);
    expect((await db.outbox({ userId: c })).filter((o) => o.message_id === msg)).toEqual([]);
  });
});

describe('보내기 제한(NOTE-R9)', () => {
  it('NOTE-R9: 답 안 한 쪽지가 있으면 그 사람은 skipped pending', async () => {
    const { a, b, c, gid } = await trio();
    await sendNote(a, gid, '하나', [b]);
    await db.setNow(at(NOW, 60_000));
    const res = await sendNote(a, gid, '둘', [b, c]);
    expect(res.sent).toEqual([c]);
    expect(res.skipped).toEqual([{ user_id: b, reason: 'pending' }]);
    expect(await count('public.note_recipients where recipient_id = $1', [b])).toBe(1);
  });

  it('NOTE-R9: 하루 11번째는 skipped daily_limit', async () => {
    const { a, b, gid } = await trio();
    const room = await db.as(a, async (q) => {
      const r = await q.query<{ id: string }>('select public.ensure_direct_room($1)::text as id', [b]);
      return r.rows[0]!.id;
    });
    for (let i = 0; i < 10; i++) {
      await db.setNow(at(NOW, i * 60_000));
      const res = await sendNote(a, room, `쪽지 ${i}`);
      expect(res.sent).toEqual([b]);
      const notes = await notesOf(a);
      await reply(b, notes[notes.length - 1]!.id, room, { capturedAt: at(NOW, i * 60_000) });
    }
    await db.setNow(at(NOW, 11 * 60_000));
    const res = await sendNote(a, room, '열한 번째');
    expect(res).toEqual({ sent: [], skipped: [{ user_id: b, reason: 'daily_limit' }] });
    expect(await count('public.notes where sender_id = $1', [a])).toBe(10);
    // 다음 날(새벽 4시 뒤)에는 다시 보낼 수 있다
    await db.setNow(kst('2026-12-09 04:01'));
    expect((await sendNote(a, room, '다음 날')).sent).toEqual([b]);
  });

  it('NOTE-R9: 기한 지나면 다시 보낼 수 있다', async () => {
    const { a, b, gid } = await trio();
    await sendNote(a, gid, '하나', [b]);
    await db.setNow(at(NOW, 24 * HOUR + 60_000));
    const res = await sendNote(a, gid, '둘', [b]);
    expect(res).toEqual({ sent: [b], skipped: [] });
  });
});

describe('볼 수 있는 사람(NOTE-R11)', () => {
  it('NOTE-R11: 일부 쪽지 답장은 같은 그룹 제3자에게 0행, Storage도 거부', async () => {
    const { a, b, c, gid } = await trio();
    await sendNote(a, gid, '뭐해?', [b]);
    const [note] = await notesOf(a);
    const room = note!.room_id;
    const clientId = randomUUID();
    const path = replyPath(room, note!.id, b, clientId);
    // 답한 사람만 그 경로에 올릴 수 있다
    expect(
      await pgErrorCode(
        db.as(c, (q) =>
          q.query(`insert into storage.objects (bucket_id, name, owner) values ('records', $1, $2)`, [path, c]),
        ),
      ),
    ).toBe('42501');
    await db.as(b, (q) =>
      q.query(`insert into storage.objects (bucket_id, name, owner) values ('records', $1, $2)`, [path, b]),
    );
    await reply(b, note!.id, room, { clientId });

    const seen = (uid: string) =>
      db.as(uid, async (q) => {
        const n = await q.query<{ n: number }>('select count(*)::int as n from public.notes where id = $1', [note!.id]);
        const r = await q.query<{ n: number }>(
          'select count(*)::int as n from public.note_recipients where note_id = $1',
          [note!.id],
        );
        const m = await q.query<{ n: number }>('select count(*)::int as n from public.messages where note_id = $1', [
          note!.id,
        ]);
        const o = await q.query<{ n: number }>(
          `select count(*)::int as n from storage.objects where bucket_id = 'records' and name = $1`,
          [path],
        );
        return [n.rows[0]!.n, r.rows[0]!.n, m.rows[0]!.n, o.rows[0]!.n];
      });
    expect(await seen(c)).toEqual([0, 0, 0, 0]);
    expect(await seen(a)).toEqual([1, 1, 2, 1]);
    expect(await seen(b)).toEqual([1, 1, 2, 1]);
  });

  it('NOTE-R11: 신고해 숨긴 답장은 신고한 사람에게 답장 행도 보이지 않는다', async () => {
    const { a, b, c, gid } = await trio();
    await sendNote(a, gid, '뭐해?');
    const [note] = await notesOf(a);
    const msg = await reply(b, note!.id, gid);
    await db.as(c, (q) => q.query('select public.report_content($1, $2, $3, $4)', ['message', msg, 'spam', null]));
    const rows = (uid: string) =>
      db.as(uid, async (q) => {
        const r = await q.query<{ recipient_id: string }>(
          'select recipient_id::text as recipient_id from public.note_recipients where note_id = $1 order by 1',
          [note!.id],
        );
        return r.rows.map((x) => x.recipient_id);
      });
    // c에게는 b의 답장 행이 빠지고 자기 행만 남는다. 답한 b와 다른 사람(a)은 그대로 본다
    expect(await rows(c)).toEqual([c]);
    expect(await rows(b)).toEqual([b, c].sort());
    expect(await rows(a)).toEqual([b, c].sort());
  });

  it('NOTE-R11: 전체 쪽지와 답장은 그룹 멤버 모두가 읽는다', async () => {
    const { a, b, c, gid } = await trio();
    await sendNote(a, gid, '뭐해?');
    const [note] = await notesOf(a);
    await reply(b, note!.id, gid);
    const rows = await db.as(c, async (q) => {
      const r = await q.query<{ n: number }>(
        'select count(*)::int as n from public.note_recipients where note_id = $1',
        [note!.id],
      );
      return r.rows[0]!.n;
    });
    expect(rows).toBe(2);
  });
});

describe('차단·탈퇴·보관(NOTE-R10, R12, SOC-R13)', () => {
  it('NOTE-R12: 받는 사람이 보낸 사람을 차단해도 쪽지는 만들어지고 접혀 보이며 그 사람에게 푸시가 없다', async () => {
    const { a, b, c, gid } = await trio();
    await block(b, a);
    const all = await sendNote(a, gid, '뭐해?');
    expect(all).toEqual({ sent: [b, c].sort(), skipped: [] });
    const [note] = await notesOf(a);
    expect(await recipientsOf(note!.id)).toEqual([b, c].sort());
    // 차단한 b에게는 푸시가 없고, c는 평소처럼 받는다
    expect(await db.outbox({ userId: b })).toEqual([]);
    expect((await db.outbox({ userId: c })).map((o) => o.kind)).toEqual(['note']);
    // b의 채팅에는 차단한 사용자의 메시지로 접힌다(SOC-R12)
    const folded = await db.as(
      b,
      async (q) =>
        (
          await q.query<{ blocked: boolean }>(
            'select is_blocked_sender as blocked from public.chat_messages where note_id = $1',
            [note!.id],
          )
        ).rows,
    );
    expect(folded).toEqual([{ blocked: true }]);
    // 답장은 안 된다(NOTE-R7)
    await expectPgError(reply(b, note!.id, gid), 'note_unavailable');
  });

  it('NOTE-R12: 차단한 받는 사람에게 간 쪽지도 보내기 제한에 평소처럼 센다', async () => {
    const { a, b, gid } = await trio();
    await block(b, a);
    await sendNote(a, gid, '뭐해?');
    await db.setNow(at(NOW, 60_000));
    // 답을 기다리는 쪽지가 있어 다시 보내지 않는다(NOTE-R9)
    expect(await sendNote(a, gid, '또', [b])).toEqual({ sent: [], skipped: [{ user_id: b, reason: 'pending' }] });
    // 24시간이 지나면 보낸 사람에게는 답장 시간이 지난 쪽지로 남는다
    await db.setNow(at(NOW, 24 * HOUR + 60_000));
    const res = await sendNote(a, gid, '다시', [b]);
    expect(res).toEqual({ sent: [b], skipped: [] });
  });

  it('NOTE-R12: 열린 1대1 방이 있으면 차단한 받는 사람에게도 일부 쪽지가 그 방에 만들어진다', async () => {
    const { a, b, gid } = await trio();
    const room = await db.as(
      a,
      async (q) => (await q.query<{ id: string }>('select public.ensure_direct_room($1)::text as id', [b])).rows[0]!.id,
    );
    await block(b, a);
    expect(await sendNote(a, gid, '너만', [b])).toEqual({ sent: [b], skipped: [] });
    const [note] = await notesOf(a);
    expect(note).toMatchObject({ room_id: room, audience: 'some' });
    expect(await recipientsOf(note!.id)).toEqual([b]);
    expect(await db.outbox({ userId: b })).toEqual([]);
  });

  it('NOTE-R12: 1대1 방이 없는데 받는 사람이 차단했으면 일부 쪽지는 만들지 않고 결과는 sent', async () => {
    const { a, b, c, gid } = await trio();
    await block(b, a);
    const some = await sendNote(a, gid, '너만', [b, c]);
    expect(some).toEqual({ sent: [b, c], skipped: [] });
    const notes = await notesOf(a);
    expect(notes).toHaveLength(1);
    expect(await recipientsOf(notes[0]!.id)).toEqual([c]);
    // 1대1 방도 만들지 않는다
    expect(await directRoom(a, b)).toBeUndefined();
    expect(await db.outbox({ userId: b })).toEqual([]);
  });

  it('NOTE-R12: 보낸 사람이 받는 사람을 차단했으면 note 없음, 결과는 sent', async () => {
    const { a, b, c, gid } = await trio();
    await block(a, b);
    const all = await sendNote(a, gid, '뭐해?');
    expect(all).toEqual({ sent: [b, c].sort(), skipped: [] });
    const [note] = await notesOf(a);
    expect(await recipientsOf(note!.id)).toEqual([c]);
    expect(await db.outbox({ userId: b })).toEqual([]);

    await db.setNow(at(NOW, 60_000));
    expect(await sendNote(a, gid, '너만', [b])).toEqual({ sent: [b], skipped: [] });
    expect(await count('public.notes where sender_id = $1', [a])).toBe(1);
    expect(await directRoom(a, b)).toBeUndefined();
  });

  it('NOTE-R10: 1년 지난 답장 영상은 정리 작업이 지우고 만료 알림 수에는 세지 않는다', async () => {
    const { a, b, gid } = await trio();
    await sendNote(a, gid, '뭐해?');
    const [note] = await notesOf(a);
    const clientId = randomUUID();
    await reply(b, note!.id, gid, { clientId });
    const path = replyPath(gid, note!.id, b, clientId);

    // 11개월 뒤: 만료 예고 알림에 넣지 않는다
    await db.setNow(kst('2027-11-01 10:00'));
    await db.asService((q) => q.query('select public.notify_media_expiring()'));
    expect((await db.outbox({ userId: b })).filter((o) => o.kind === 'media_expiring')).toEqual([]);

    // 1년 1분 뒤: 영상 경로만 지우고 행·쪽지 메시지는 남긴다
    await db.setNow(at(NOW, (365 * 24 + 1) * HOUR));
    await db.asService((q) => q.query('select public.expire_record_media()'));
    const row = await db.admin.query<{ video_path: string | null; expired: boolean }>(
      `select video_path, media_expired_at is not null as expired
         from public.note_recipients where note_id = $1 and recipient_id = $2`,
      [note!.id, b],
    );
    expect(row.rows[0]).toEqual({ video_path: null, expired: true });
    expect(await count(`public.storage_deletions where bucket = 'records' and path = $1`, [path])).toBe(1);
    expect(await count('public.messages where note_id = $1', [note!.id])).toBe(2);
    // 다시 불러도 같은 경로를 또 넣지 않는다
    await db.asService((q) => q.query('select public.expire_record_media()'));
    expect(await count(`public.storage_deletions where bucket = 'records' and path = $1`, [path])).toBe(1);
  });

  it('SOC-R13: 탈퇴하면 보낸 쪽지와 찍은 답장 영상이 지워진다', async () => {
    const { a, b, c, gid } = await trio();
    await sendNote(a, gid, '뭐해?');
    const [aNote] = await notesOf(a);
    await sendNote(c, gid, '나도 궁금', [b]);
    const [cNote] = await notesOf(c);
    const c1 = randomUUID();
    const c2 = randomUUID();
    await reply(b, aNote!.id, gid, { clientId: c1 });
    await reply(b, cNote!.id, cNote!.room_id, { clientId: c2 });
    const cReply = randomUUID();
    await reply(c, aNote!.id, gid, { clientId: cReply });

    // 보낸 사람 a 탈퇴: a가 보낸 쪽지와 그 메시지가 지워지고, 거기 달린 답장 영상 파일도 정리 예약
    await db.asService((q) => q.query('select public.delete_account_data($1)', [a]));
    expect(await count('public.notes where sender_id is not distinct from $1 or id = $2', [a, aNote!.id])).toBe(0);
    expect(await count('public.messages where note_id = $1', [aNote!.id])).toBe(0);
    expect(
      await count(`public.storage_deletions where bucket = 'records' and path = any($1::text[])`, [
        [replyPath(gid, aNote!.id, b, c1), replyPath(gid, aNote!.id, c, cReply)],
      ]),
    ).toBe(2);

    // 답한 사람 b 탈퇴: b가 찍은 답장 영상과 답장 메시지가 지워지고, c의 쪽지는 남는다
    await db.asService((q) => q.query('select public.delete_account_data($1)', [b]));
    expect(await count('public.note_recipients where recipient_id = $1', [b])).toBe(0);
    expect(await count(`public.messages where type = 'note_reply' and note_id = $1`, [cNote!.id])).toBe(0);
    expect(await count('public.notes where id = $1', [cNote!.id])).toBe(1);
    expect(
      await count(`public.storage_deletions where bucket = 'records' and path = $1`, [
        replyPath(cNote!.room_id, cNote!.id, b, c2),
      ]),
    ).toBe(1);
  });
});

describe('답장 영상 파일(NOTE-R6)', () => {
  it('NOTE-R6: 저장된 답장 영상 파일은 덮어쓸 수 없다', async () => {
    const { a, b, gid } = await trio();
    await sendNote(a, gid, '뭐해?');
    const [note] = await notesOf(a);
    const clientId = randomUUID();
    const path = replyPath(gid, note!.id, b, clientId);
    const upload = () =>
      db.as(b, (q) =>
        q.query(`insert into storage.objects (bucket_id, name, owner) values ('records', $1, $2)`, [path, b]),
      );
    const overwrite = () =>
      db.as(b, async (q) => {
        const r = await q.query(
          `update storage.objects set created_at = now() where bucket_id = 'records' and name = $1`,
          [path],
        );
        return r.affectedRows ?? 0;
      });
    await upload();
    // 답장 저장 전에는 재시도 덮어쓰기가 된다
    expect(await overwrite()).toBe(1);
    await reply(b, note!.id, gid, { clientId });
    // 저장 뒤에는 덮어쓰기·새로 올리기 모두 안 된다
    expect(await pgErrorCode(overwrite())).toBe('42501');
    await db.admin.query(`delete from storage.objects where bucket_id = 'records' and name = $1`, [path]);
    expect(await pgErrorCode(upload())).toBe('42501');
    // 다른 경로 모양(기록 규칙 밖)도 올릴 수 없다
    expect(
      await pgErrorCode(
        db.as(b, (q) =>
          q.query(`insert into storage.objects (bucket_id, name, owner) values ('records', $1, $2)`, [
            `${gid}/notes/${note!.id}/${randomUUID()}.mp4`,
            b,
          ]),
        ),
      ),
    ).toBe('42501');
  });
});

describe('권한(SEC)', () => {
  it('SEC: notes·note_recipients 직접 insert/update 거부, RPC는 anon 거부', async () => {
    const { a, b, gid } = await trio();
    await sendNote(a, gid, '뭐해?');
    const [note] = await notesOf(a);
    expect(
      await pgErrorCode(
        db.as(a, (q) =>
          q.query(
            `insert into public.notes (room_id, sender_id, body, audience, expires_at) values ($1, $2, '하이', 'all', now())`,
            [gid, a],
          ),
        ),
      ),
    ).toBe('42501');
    expect(
      await pgErrorCode(
        db.as(b, (q) =>
          q.query('insert into public.note_recipients (note_id, recipient_id) values ($1, $2)', [note!.id, b]),
        ),
      ),
    ).toBe('42501');
    expect(
      await pgErrorCode(
        db.as(b, (q) => q.query(`update public.note_recipients set replied_at = now() where note_id = $1`, [note!.id])),
      ),
    ).toBe('42501');
    expect(
      await pgErrorCode(db.as(a, (q) => q.query(`update public.notes set body = '바꿈' where id = $1`, [note!.id]))),
    ).toBe('42501');
    expect(await pgErrorCode(sendNoteAsAnon(gid))).toBe('42501');
    expect(
      await pgErrorCode(
        db.as(null, (q) =>
          q.query('select public.submit_note_reply($1, $2, $3, null, now())', [note!.id, randomUUID(), 'x']),
        ),
      ),
    ).toBe('42501');
  });
});

describe('탈퇴와 방 삭제(SOC-R13)', () => {
  it('SOC-R13: 쪽지가 있는 방의 마지막 멤버도 계정 삭제가 끝까지 되고 답장 영상 prefix가 정리 예약된다', async () => {
    const { a, b, c, gid } = await trio();
    await sendNote(a, gid, '뭐해?', [b]);
    const [note] = await notesOf(a);
    const room = note!.room_id;
    await reply(b, note!.id, room);
    // b·c가 모두 나가 a만 남는다. a가 탈퇴하면 a 혼자인 방(1대1 방)과 그룹이 지워진다
    await leave(b, room);
    await leave(b, gid);
    await leave(c, gid);
    await db.asService((q) => q.query('select public.delete_account_data($1)', [a]));
    expect(await count('public.groups where id = any($1::uuid[])', [[room, gid]])).toBe(0);
    expect(await count('public.notes where id = $1', [note!.id])).toBe(0);
    expect(
      await count(`public.storage_deletions where bucket = 'records' and path = $1 and is_prefix`, [`${room}/`]),
    ).toBe(1);
  });
});

describe('권한(SEC) 메시지', () => {
  it('SEC: 사용자는 note·note_reply 메시지와 note_id를 직접 넣을 수 없다', async () => {
    const { a, b, gid } = await trio();
    await sendNote(a, gid, '뭐해?');
    const [note] = await notesOf(a);
    for (const type of ['note', 'note_reply']) {
      expect(
        await pgErrorCode(
          db.as(b, (q) =>
            q.query(`insert into public.messages (group_id, sender_id, type, body) values ($1, $2, $3, '하이')`, [
              gid,
              b,
              type,
            ]),
          ),
        ),
      ).toBe('42501');
    }
    expect(
      await pgErrorCode(
        db.as(b, (q) =>
          q.query(
            `insert into public.messages (group_id, sender_id, type, body, note_id) values ($1, $2, 'text', '하이', $3)`,
            [gid, b, note!.id],
          ),
        ),
      ),
    ).toBe('42501');
    // 메시지 update 정책이 없어 바뀌는 행이 없다
    await db.as(b, (q) => q.query(`update public.messages set note_id = null where note_id = $1`, [note!.id]));
    expect(await count('public.messages where note_id = $1', [note!.id])).toBe(1);
    expect(await count(`public.messages where group_id = $1 and type in ('note', 'note_reply')`, [gid])).toBe(1);
  });
});

const sendNoteAsAnon = (gid: string) => db.as(null, (q) => q.query(`select public.send_note($1, '하이', null)`, [gid]));
