/**
 * 채팅 사진 1장(03-chat, M5 Task 13). CHAT-R5, R7, GRP-R14
 * 경로 규칙: chat-images 버킷의 `{group_id}/{message_id}.jpg`. messages.image_path도 같은 값이어야 한다.
 */
import { randomUUID } from 'node:crypto';
import { createTestDb, pgErrorCode, type TestDb } from './helpers/db';

let db: TestDb;
beforeAll(async () => {
  db = await createTestDb();
});
afterAll(async () => {
  await db.close();
});

const onboarded = () => db.createUser({ onboarded: true });

/** uid 본인 권한으로 image 메시지를 넣는다 */
const sendImage = (uid: string, groupId: string, id: string, imagePath: string | null) =>
  db.as(uid, (q) =>
    q.query(
      `insert into public.messages (id, group_id, sender_id, type, image_path) values ($1, $2, $3, 'image', $4)`,
      [id, groupId, uid, imagePath],
    ),
  );

const upload = (uid: string, name: string) =>
  db.as(uid, (q) =>
    q.query(`insert into storage.objects (bucket_id, name, owner) values ('chat-images', $1, $2)`, [name, uid]),
  );

const canRead = async (uid: string, name: string) =>
  (
    await db.as(uid, (q) =>
      q.query(`select 1 from storage.objects where bucket_id = 'chat-images' and name = $1`, [name]),
    )
  ).rows.length === 1;

describe('채팅 사진 메시지', () => {
  it('CHAT-R5: 다른 그룹 경로·다른 id의 image_path 거부', async () => {
    const a = await onboarded();
    const gid = await db.seedGroup(a, []);
    const other = await db.seedGroup(a, [], '다른집');
    const id = randomUUID();

    expect(await pgErrorCode(sendImage(a, gid, id, `${other}/${id}.jpg`))).toBe('42501');
    expect(await pgErrorCode(sendImage(a, gid, id, `${gid}/${randomUUID()}.jpg`))).toBe('42501');
    expect(await pgErrorCode(sendImage(a, gid, id, `${gid}/${id}.png`))).toBe('42501');
    // text 메시지에 사진 경로를 붙일 수 없다
    expect(
      await pgErrorCode(
        db.as(a, (q) =>
          q.query(
            `insert into public.messages (id, group_id, sender_id, type, body, image_path) values ($1, $2, $3, 'text', '글', $4)`,
            [id, gid, a, `${gid}/${id}.jpg`],
          ),
        ),
      ),
    ).toBe('42501');

    await sendImage(a, gid, id, `${gid}/${id}.jpg`);
    const r = await db.admin.query<{ type: string; image_path: string }>(
      'select type, image_path from public.messages where id = $1',
      [id],
    );
    expect(r.rows).toEqual([{ type: 'image', image_path: `${gid}/${id}.jpg` }]);
  });

  it('CHAT-R5: image인데 image_path 없음 거부', async () => {
    const a = await onboarded();
    const gid = await db.seedGroup(a, []);
    const code = await pgErrorCode(sendImage(a, gid, randomUUID(), null));
    expect(['42501', '23514']).toContain(code);
    const n = await db.admin.query<{ n: number }>(
      `select count(*)::int as n from public.messages where group_id = $1 and type = 'image'`,
      [gid],
    );
    expect(n.rows[0]!.n).toBe(0);
  });
});

describe('Storage chat-images', () => {
  it('CHAT-R7: 비멤버의 chat-images 읽기·쓰기 거부', async () => {
    const a = await onboarded();
    const b = await onboarded();
    const stranger = await onboarded();
    const gid = await db.seedGroup(a, [b]);
    await db.seedGroup(stranger, [], '남의집');
    const name = `${gid}/${randomUUID()}.jpg`;

    await upload(a, name);
    expect(await canRead(a, name)).toBe(true);
    expect(await canRead(b, name)).toBe(true);
    expect(await canRead(stranger, name)).toBe(false);
    expect(
      (
        await db.as(null, (q) =>
          q.query(`select 1 from storage.objects where bucket_id = 'chat-images' and name = $1`, [name]),
        )
      ).rows,
    ).toHaveLength(0);

    expect(await pgErrorCode(upload(stranger, `${gid}/${randomUUID()}.jpg`))).toBe('42501');
    // 멤버라도 owner를 남으로 적거나 경로 규칙을 벗어나면 거부
    expect(
      await pgErrorCode(
        db.as(b, (q) =>
          q.query(`insert into storage.objects (bucket_id, name, owner) values ('chat-images', $1, $2)`, [
            `${gid}/${randomUUID()}.jpg`,
            a,
          ]),
        ),
      ),
    ).toBe('42501');
    expect(await pgErrorCode(upload(b, `${gid}/x.jpg`))).toBe('42501');
    expect(await pgErrorCode(upload(b, 'not-a-uuid/x.jpg'))).toBe('42501');

    // 나간 멤버도 읽기·쓰기 거부
    await db.as(b, (q) => q.query('select public.leave_group($1)', [gid]));
    expect(await canRead(b, name)).toBe(false);
    expect(await pgErrorCode(upload(b, `${gid}/${randomUUID()}.jpg`))).toBe('42501');
  });

  it('CHAT-R5: chat-images 버킷은 비공개, image/jpeg만, 크기 상한', async () => {
    const r = await db.admin.query<{ public: boolean; file_size_limit: number; allowed_mime_types: string[] }>(
      `select public, file_size_limit::int as file_size_limit, allowed_mime_types from storage.buckets where id = 'chat-images'`,
    );
    expect(r.rows).toEqual([{ public: false, file_size_limit: 2097152, allowed_mime_types: ['image/jpeg'] }]);
  });

  it('CHAT-R5: 남의 채팅 사진은 덮어쓸 수 없음(update 0행)', async () => {
    const a = await onboarded();
    const b = await onboarded();
    const gid = await db.seedGroup(a, [b]);
    const name = `${gid}/${randomUUID()}.jpg`;
    await upload(a, name);

    const r = await db.as(b, (q) =>
      q.query(`update storage.objects set owner = $2 where bucket_id = 'chat-images' and name = $1`, [name, b]),
    );
    expect(r.affectedRows).toBe(0);
    // 본인도 update 정책이 없어 바꿀 수 없다
    const own = await db.as(a, (q) =>
      q.query(`update storage.objects set owner = $2 where bucket_id = 'chat-images' and name = $1`, [name, a]),
    );
    expect(own.affectedRows).toBe(0);
    const d = await db.as(b, (q) =>
      q.query(`delete from storage.objects where bucket_id = 'chat-images' and name = $1`, [name]),
    );
    expect(d.affectedRows).toBe(0);
    const owner = await db.admin.query<{ owner: string }>(
      `select owner::text as owner from storage.objects where bucket_id = 'chat-images' and name = $1`,
      [name],
    );
    expect(owner.rows).toEqual([{ owner: a }]);
  });
});

describe('그룹 삭제와 사진 정리', () => {
  it('GRP-R14: 그룹 삭제 시 chat-images도 접두사 정리 대상', async () => {
    const a = await onboarded();
    const gid = await db.seedGroup(a, []);
    await db.as(a, (q) => q.query('select public.delete_group($1)', [gid]));
    const d = await db.admin.query<{ bucket: string; path: string; is_prefix: boolean }>(
      'select bucket, path, is_prefix from public.storage_deletions where path = $1 order by bucket',
      [`${gid}/`],
    );
    expect(d.rows).toEqual([
      { bucket: 'chat-images', path: `${gid}/`, is_prefix: true },
      { bucket: 'records', path: `${gid}/`, is_prefix: true },
    ]);
  });

  it("GRP-R14: storage_deletions.bucket에 'chat-images' 허용", async () => {
    await db.admin.query(`insert into public.storage_deletions (bucket, path) values ('chat-images', 'x/y.jpg')`);
    expect(
      await pgErrorCode(db.admin.query(`insert into public.storage_deletions (bucket, path) values ('nope', 'x')`)),
    ).toBe('23514');
    // authenticated는 delete_group_rows를 직접 부를 수 없다(다시 만든 뒤에도 권한 유지)
    const a = await onboarded();
    const gid = await db.seedGroup(a, []);
    expect(await pgErrorCode(db.as(a, (q) => q.query('select public.delete_group_rows($1)', [gid])))).toBe('42501');
  });
});

describe('사진 푸시', () => {
  /** 닉네임을 가진 온보딩 사용자 */
  const named = (nickname: string) => db.createUser({ nickname, onboarded: true });
  const sendPhoto = async (uid: string, gid: string) => {
    const id = randomUUID();
    await sendImage(uid, gid, id, `${gid}/${id}.jpg`);
    return id;
  };
  const chatPushTo = async (uid: string, mid: string) =>
    (await db.outbox({ userId: uid })).filter((r) => r.kind === 'chat' && r.message_id === mid);

  it("CHAT-R8: 사진 메시지도 채팅 푸시를 보내고 본문은 '닉네임: 사진을 보냈어요'", async () => {
    const a = await named('엄마');
    const b = await named('아들');
    const gid = await db.seedGroup(a, [b], '우리 가족');
    const mid = await sendPhoto(a, gid);
    const rows = await chatPushTo(b, mid);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toEqual(
      expect.objectContaining({
        group_id: gid,
        kind: 'chat',
        title: '우리 가족',
        body: '엄마: 사진을 보냈어요',
        data: { kind: 'chat', groupId: gid },
      }),
    );
    const thread = await db.admin.query<{ thread_id: string }>(
      'select thread_id from public.push_outbox where message_id = $1 and user_id = $2',
      [mid, b],
    );
    expect(thread.rows).toEqual([{ thread_id: `group:${gid}` }]);
  });

  it('CHAT-R8: 사진 푸시도 보낸 사람·채팅 알림 끈 멤버·차단한 멤버에게는 가지 않음', async () => {
    const a = await named('보낸이');
    const muted = await named('끈사람');
    const blocker = await named('차단한사람');
    const plain = await named('보통');
    const gid = await db.seedGroup(a, [muted, blocker, plain]);
    await db.as(muted, (q) => q.query('select public.set_chat_muted($1, true)', [gid]));
    await db.as(blocker, (q) => q.query('select public.block_user($1)', [a]));
    const mid = await sendPhoto(a, gid);
    expect(await chatPushTo(a, mid)).toHaveLength(0);
    expect(await chatPushTo(muted, mid)).toHaveLength(0);
    expect(await chatPushTo(blocker, mid)).toHaveLength(0);
    expect(await chatPushTo(plain, mid)).toHaveLength(1);
  });
});
