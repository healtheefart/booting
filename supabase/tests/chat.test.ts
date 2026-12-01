/**
 * 채팅 쓰기 정책·읽음·채팅 알림 끄기(03-chat, M2 Task 2). CHAT-R1, R2, R7, R10, R12, R13
 * 메시지 created_at은 트리거가 app_now()로 정하고, system 메시지는 now()(기본값)를 쓴다.
 * 안 읽은 수 테스트는 시각을 고정하지 않고(app_now() = now()) 실제 시각 순서로 센다.
 */
import { randomUUID } from 'node:crypto';
import { createTestDb, expectPgError, pgErrorCode, type TestDb } from './helpers/db';
import { kst, makeChallenge } from './helpers/fixtures';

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

/** uid 본인 권한으로 text 메시지를 넣는다 */
const send = (uid: string, groupId: string, body: string, id: string = randomUUID()) =>
  db.as(uid, (q) =>
    q.query(`insert into public.messages (id, group_id, sender_id, type, body) values ($1, $2, $3, 'text', $4)`, [
      id,
      groupId,
      uid,
      body,
    ]),
  );

const messageCount = async (where: string, params: unknown[]) =>
  (await db.admin.query<{ n: number }>(`select count(*)::int as n from public.messages where ${where}`, params))
    .rows[0]!.n;

async function unread(uid: string): Promise<Record<string, number>> {
  const r = await db.as(uid, (q) =>
    q.query<{ group_id: string; unread: number }>(
      'select group_id::text as group_id, unread from public.unread_counts()',
    ),
  );
  return Object.fromEntries(r.rows.map((row) => [row.group_id, row.unread]));
}

/** 오늘(실제 시각 기준 KST 4시 경계)의 day_key를 'YYYY-MM-DD'로. offsetDays만큼 옮긴다 */
function realDayKey(offsetDays = 0): string {
  const ms = Date.now() + (9 - 4) * 3600_000 + offsetDays * 86400_000;
  return new Date(ms).toISOString().slice(0, 10);
}

/** 실제 시각으로 기록한다(촬영은 2분 전). 끝나면 시각 고정을 푼다 */
async function recordNow(uid: string, challengeId: string): Promise<string> {
  const captured = Date.now() - 120_000;
  await db.setNow(new Date(captured + 60_000).toISOString());
  const id = await db.insertRecord(uid, challengeId, { capturedAt: new Date(captured).toISOString() });
  await db.setNow(null);
  return id;
}

describe('메시지 쓰기', () => {
  it('CHAT-R1: 멤버의 text 1자·1000자 허용, 빈 문자열·공백만·1001자 거부', async () => {
    const a = await onboarded();
    const gid = await db.seedGroup(a, []);
    await send(a, gid, '가');
    await send(a, gid, '가'.repeat(1000));
    expect(await messageCount(`group_id = $1 and type = 'text'`, [gid])).toBe(2);

    for (const body of ['', '   ', '가'.repeat(1001)]) {
      expect({ len: body.length, code: await pgErrorCode(send(a, gid, body)) }).toEqual({
        len: body.length,
        code: '23514',
      });
    }
    expect(await messageCount(`group_id = $1 and type = 'text'`, [gid])).toBe(2);
  });

  it('CHAT-R1: 줄바꿈·탭·전각 공백만 있는 본문도 거부', async () => {
    const a = await onboarded();
    const gid = await db.seedGroup(a, []);
    for (const body of ['\n', '\n\n', '\t \r\n', '　', '  ']) {
      expect({ body, code: await pgErrorCode(send(a, gid, body)) }).toEqual({ body, code: '23514' });
    }
    await send(a, gid, '\n가\n');
    expect(await messageCount(`group_id = $1 and type = 'text'`, [gid])).toBe(1);
  });

  it('CHAT-R1: 글자 v·f로만 된 본문은 허용하고 세로 탭·폼 피드만 있는 본문은 거부', async () => {
    const a = await onboarded();
    const gid = await db.seedGroup(a, []);
    for (const body of ['v', 'vv', 'v v', 'f']) await send(a, gid, body);
    expect(await messageCount(`group_id = $1 and type = 'text'`, [gid])).toBe(4);
    for (const body of ['\u000b', '\u000c', ' \u000b ']) {
      expect({ body, code: await pgErrorCode(send(a, gid, body)) }).toEqual({ body, code: '23514' });
    }
  });

  it('CHAT-R2: 같은 id 두 번째 INSERT는 23505이고 메시지 1건', async () => {
    const a = await onboarded();
    const gid = await db.seedGroup(a, []);
    const id = randomUUID();
    await send(a, gid, '안녕', id);
    expect(await pgErrorCode(send(a, gid, '안녕', id))).toBe('23505');
    expect(await messageCount('id = $1', [id])).toBe(1);
  });

  it('CHAT-R7: 비멤버 insert 거부, 다른 그룹 사용자 select 0행', async () => {
    const a = await onboarded();
    const gid = await db.seedGroup(a, []);
    await send(a, gid, '우리끼리');
    const outsider = await onboarded();
    await db.seedGroup(outsider, [], '남의 집');

    expect(await pgErrorCode(send(outsider, gid, '몰래'))).toBe('42501');
    const r = await db.as(outsider, (q) => q.query('select id from public.messages where group_id = $1', [gid]));
    expect(r.rows).toHaveLength(0);
  });

  it('CHAT-R7: 나간 멤버 insert 거부', async () => {
    const a = await onboarded();
    const b = await onboarded();
    const gid = await db.seedGroup(a, [b]);
    await db.as(b, (q) => q.query('select public.leave_group($1)', [gid]));
    expect(await pgErrorCode(send(b, gid, '아직 있어요'))).toBe('42501');
    expect(await messageCount(`group_id = $1 and sender_id = $2`, [gid, b])).toBe(0);
  });

  it("CHAT-R7: sender_id가 남이면 거부, type 'system' 거부, type 'image'는 경로 없음·경로 규칙 밖이면 거부(M5)", async () => {
    const a = await onboarded();
    const b = await onboarded();
    const gid = await db.seedGroup(a, [b]);

    const asOther = db.as(a, (q) =>
      q.query(`insert into public.messages (group_id, sender_id, type, body) values ($1, $2, 'text', '가짜')`, [
        gid,
        b,
      ]),
    );
    expect(await pgErrorCode(asOther)).toBe('42501');

    const system = db.as(a, (q) =>
      q.query(`insert into public.messages (group_id, sender_id, type, body) values ($1, $2, 'system', '가짜 소식')`, [
        gid,
        a,
      ]),
    );
    expect(await pgErrorCode(system)).toBe('42501');

    const image = db.as(a, (q) =>
      q.query(`insert into public.messages (group_id, sender_id, type, body) values ($1, $2, 'image', null)`, [gid, a]),
    );
    expect(await pgErrorCode(image)).toBe('42501');
    // '{group_id}/{id}.jpg'가 아닌 경로(CHAT-R5, 맞는 경로는 chat-images.test.ts)
    const imageWithPath = db.as(a, (q) =>
      q.query(`insert into public.messages (group_id, sender_id, type, image_path) values ($1, $2, 'image', $3)`, [
        gid,
        a,
        `${gid}/x.jpg`,
      ]),
    );
    expect(await pgErrorCode(imageWithPath)).toBe('42501');

    expect(await messageCount(`group_id = $1 and type <> 'system'`, [gid])).toBe(0);
    expect(await messageCount(`group_id = $1 and body like '가짜%'`, [gid])).toBe(0);
  });

  it('CHAT-R7: created_at을 직접 넣으면 42501(컬럼 권한), 넣지 않으면 app_now()', async () => {
    const a = await onboarded();
    const gid = await db.seedGroup(a, []);
    const now = kst('2026-11-23 12:00');
    await db.setNow(now);

    const forged = db.as(a, (q) =>
      q.query(
        `insert into public.messages (group_id, sender_id, type, body, created_at) values ($1, $2, 'text', '미래', $3)`,
        [gid, a, '2099-01-01T00:00:00Z'],
      ),
    );
    expect(await pgErrorCode(forged)).toBe('42501');

    const id = randomUUID();
    await send(a, gid, '지금', id);
    const r = await db.admin.query<{ ok: boolean }>(
      'select created_at = $2::timestamptz as ok from public.messages where id = $1',
      [id, now],
    );
    expect(r.rows[0]!.ok).toBe(true);
  });

  it('CHAT-R7: 본인 메시지 update·delete 0행', async () => {
    const a = await onboarded();
    const gid = await db.seedGroup(a, []);
    const id = randomUUID();
    await send(a, gid, '원래 말', id);

    const upd = await db.as(a, (q) => q.query(`update public.messages set body = '고친 말' where id = $1`, [id]));
    expect(upd.affectedRows ?? 0).toBe(0);
    const del = await db.as(a, (q) => q.query('delete from public.messages where id = $1', [id]));
    expect(del.affectedRows ?? 0).toBe(0);

    const r = await db.admin.query<{ body: string }>('select body from public.messages where id = $1', [id]);
    expect(r.rows).toEqual([{ body: '원래 말' }]);
  });
});

// PGlite의 now()는 밀리초 단위다. 읽음(last_read_at)과 다음 메시지가 같은 밀리초에 찍히면
// `created_at > last_read_at`이 거짓이 되어 빠른 CI에서만 실패한다. 읽음 뒤 다음 밀리초까지 기다린다.
const nextMillisecond = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 5));

describe('안 읽은 수·읽음', () => {
  it('CHAT-R12: unread_counts는 last_read_at 이후 남의 메시지만 세고 mark_read 뒤 0', async () => {
    const a = await onboarded();
    const b = await onboarded();
    const gid = await db.seedGroup(a, [b]);
    await nextMillisecond();
    const before = { a: (await unread(a))[gid]!, b: (await unread(b))[gid]! };
    expect(before.b).toBe(0);

    await send(a, gid, '하나');
    await send(a, gid, '둘');
    await send(b, gid, '셋');

    expect((await unread(b))[gid]).toBe(2);
    expect((await unread(a))[gid]).toBe(before.a + 1);

    await db.as(b, (q) => q.query('select public.mark_read($1)', [gid]));
    expect((await unread(b))[gid]).toBe(0);
    await db.as(a, (q) => q.query('select public.mark_read($1)', [gid]));
    expect((await unread(a))[gid]).toBe(0);

    // 다른 그룹은 따로 센다
    const other = await db.seedGroup(b, []);
    await send(b, other, '혼자');
    const counts = await unread(b);
    expect(counts[gid]).toBe(0);
    expect(counts[other]).toBe(0);
    expect(Object.keys(await unread(a))).not.toContain(other);
  });

  it('CHAT-R12: 내 기록의 활동 소식과 내가 만든 챌린지 안내는 세지 않음, 남의 기록 활동 소식은 셈', async () => {
    const a = await onboarded('기록이');
    const b = await onboarded('보는이');
    const gid = await db.seedGroup(a, [b]);
    await db.as(a, (q) => q.query('select public.mark_read($1)', [gid]));
    await db.as(b, (q) => q.query('select public.mark_read($1)', [gid]));
    await nextMillisecond();

    const cid = await makeChallenge(db, a, { group_id: gid, start_date: realDayKey(-1), end_date: realDayKey(30) });
    await db.as(b, (q) => q.query('select public.join_challenge($1)', [cid]));
    expect((await unread(a))[gid]).toBe(0); // 내가 만든 챌린지 안내
    expect((await unread(b))[gid]).toBe(1); // 남이 만든 챌린지 안내

    await recordNow(a, cid);
    expect((await unread(a))[gid]).toBe(0); // 내 기록 소식
    expect((await unread(b))[gid]).toBe(2); // 남의 기록 소식

    await recordNow(b, cid);
    expect((await unread(a))[gid]).toBe(1);
    expect((await unread(b))[gid]).toBe(2);
  });

  it('CHAT-R12: 다른 사람의 group_members.last_read_at·chat_muted는 바꿀 수 없음', async () => {
    const a = await onboarded();
    const b = await onboarded();
    const gid = await db.seedGroup(a, [b]);
    const snapshot = async () =>
      (
        await db.admin.query<{ last_read_at: string; chat_muted: boolean }>(
          'select last_read_at::text, chat_muted from public.group_members where group_id = $1 and user_id = $2',
          [gid, b],
        )
      ).rows[0];
    const before = await snapshot();

    const upd = await db.as(a, (q) =>
      q.query(
        `update public.group_members set last_read_at = now() + interval '1 day', chat_muted = true
         where group_id = $1 and user_id = $2`,
        [gid, b],
      ),
    );
    expect(upd.affectedRows ?? 0).toBe(0);
    // RPC는 본인 행만 바꾼다
    await db.as(a, async (q) => {
      await q.query('select public.mark_read($1)', [gid]);
      await q.query('select public.set_chat_muted($1, true)', [gid]);
    });
    expect(await snapshot()).toEqual(before);
  });

  it('CHAT-R12: 본인 group_members 행도 직접 update는 0행(left_at·role·chat_muted를 RPC 밖에서 못 바꿈)', async () => {
    const a = await onboarded();
    const b = await onboarded();
    const gid = await db.seedGroup(a, [b]);
    await db.as(b, (q) => q.query('select public.leave_group($1)', [gid]));

    const tries = [
      `update public.group_members set left_at = null, role = 'owner' where user_id = auth.uid()`,
      `update public.group_members set chat_muted = true where user_id = auth.uid()`,
      `update public.group_members set last_read_at = now() + interval '1 day' where user_id = auth.uid()`,
    ];
    for (const uid of [a, b]) {
      for (const sql of tries) {
        let affected = 0;
        const code = await pgErrorCode(
          db.as(uid, async (q) => {
            affected = (await q.query(sql)).affectedRows ?? 0;
          }),
        );
        expect({ sql, ok: code === '42501' || (code === undefined && affected === 0) }).toEqual({ sql, ok: true });
      }
    }
    const rows = await db.admin.query<{ user_id: string; role: string; left: boolean; chat_muted: boolean }>(
      `select user_id::text, role, left_at is not null as left, chat_muted from public.group_members
       where group_id = $1 order by joined_at, user_id`,
      [gid],
    );
    expect(rows.rows).toEqual([
      { user_id: a, role: 'owner', left: false, chat_muted: false },
      { user_id: b, role: 'member', left: true, chat_muted: false },
    ]);
  });

  it('CHAT-R12: 비멤버 mark_read는 not_member', async () => {
    const a = await onboarded();
    const b = await onboarded();
    const gid = await db.seedGroup(a, [b]);
    const outsider = await onboarded();
    await expectPgError(
      db.as(outsider, (q) => q.query('select public.mark_read($1)', [gid])),
      'not_member',
    );
    await db.as(b, (q) => q.query('select public.leave_group($1)', [gid]));
    await expectPgError(
      db.as(b, (q) => q.query('select public.mark_read($1)', [gid])),
      'not_member',
    );
    await expectPgError(
      db.as(outsider, (q) => q.query('select public.set_chat_muted($1, true)', [gid])),
      'not_member',
    );
    // anon은 실행 권한이 없다
    expect(await pgErrorCode(db.as(null, (q) => q.query('select public.mark_read($1)', [gid])))).toBe('42501');
  });

  it('CHAT-R10: set_chat_muted(true) 후 chat_muted true', async () => {
    const a = await onboarded();
    const b = await onboarded();
    const gid = await db.seedGroup(a, [b]);
    const muted = async () =>
      (
        await db.admin.query<{ chat_muted: boolean }>(
          'select chat_muted from public.group_members where group_id = $1 and user_id = $2',
          [gid, b],
        )
      ).rows[0]!.chat_muted;

    await db.as(b, (q) => q.query('select public.set_chat_muted($1, true)', [gid]));
    expect(await muted()).toBe(true);
    await db.as(b, (q) => q.query('select public.set_chat_muted($1, false)', [gid]));
    expect(await muted()).toBe(false);
  });

  it('CHAT-R13: 그룹 삭제(마지막 멤버 leave_group) 시 messages 0건', async () => {
    const a = await onboarded();
    const b = await onboarded();
    const gid = await db.seedGroup(a, [b]);
    await send(a, gid, '안녕');
    await send(b, gid, '안녕하세요');
    await db.as(b, (q) => q.query('select public.leave_group($1)', [gid]));
    await db.as(a, (q) => q.query('select public.leave_group($1)', [gid]));
    expect(await messageCount('group_id = $1', [gid])).toBe(0);
  });
});
