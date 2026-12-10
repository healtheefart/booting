/**
 * 저장이 거부돼 어느 행도 가리키지 않는 records 버킷 파일 정리(#295).
 * 마지막으로 올린(덮어쓴) 지 48시간이 지났는데 records.video_path·thumb_path, note_recipients.video_path
 * 어느 것도 가리키지 않으면 storage_deletions에 넣는다(purge-storage가 지움).
 * 기록·쪽지 답장은 찍은 시각 + 24시간이 지나면 저장이 거부되므로, 48시간 지난 고아 파일은 다시 저장될 수 없다.
 */
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { createTestDb, pgErrorCode, type TestDb } from './helpers/db';
import { addMember, kst, makeChallenge, makeGroup, recordAt } from './helpers/fixtures';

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
const at = (ms: number) => new Date(Date.parse(NOW) + ms).toISOString();

const sweep = () => db.asService((q) => q.query<{ n: number }>('select public.queue_orphan_record_media() as n'));

/** 기기 대기열이 Storage에 올린 파일(행 저장 전). 올린 시각과 마지막 덮어쓴 시각을 정한다. */
async function putObject(name: string, owner: string, createdAt: string, updatedAt: string = createdAt) {
  await db.admin.query(
    `insert into storage.objects (bucket_id, name, owner, created_at, updated_at) values ('records', $1, $2, $3, $4)`,
    [name, owner, createdAt, updatedAt],
  );
}

const queued = async (name: string) =>
  (
    await db.admin.query<{ n: number }>(
      `select count(*)::int as n from public.storage_deletions where bucket = 'records' and path = $1 and not is_prefix`,
      [name],
    )
  ).rows[0]!.n;

async function noteRoom() {
  await db.setNow(NOW);
  const sender = await db.createUser({ nickname: '보낸이', onboarded: true });
  const group = await makeGroup(db, sender);
  const recipient = await addMember(db, group, sender, '받는이');
  const res = await db.as(sender, (q) =>
    q.query<{ res: { sent: string[] } }>('select public.send_note($1, $2, $3::uuid[]) as res', [
      group,
      '오늘 뭐 했어?',
      [recipient],
    ]),
  );
  expect(res.rows[0]!.res.sent).toEqual([recipient]);
  // 한 사람에게 보낸 쪽지는 두 사람의 1대1 방에 생긴다. 답장 경로는 쪽지의 방 id를 쓴다.
  const note = (
    await db.admin.query<{ id: string; room_id: string }>(
      'select id::text as id, room_id::text as room_id from public.notes where sender_id = $1',
      [sender],
    )
  ).rows[0]!;
  return { sender, room: note.room_id, recipient, noteId: note.id };
}

const replyPath = (room: string, noteId: string, uid: string, clientId: string) =>
  `${room}/notes/${noteId}/${uid}-${clientId}.mp4`;

describe('queue_orphan_record_media', () => {
  it('#295: 기한이 지나 거부된 쪽지 답장 영상은 올린 지 48시간이 지나면 정리 예약', async () => {
    const { room, recipient, noteId } = await noteRoom();
    const clientId = randomUUID();
    const name = replyPath(room, noteId, recipient, clientId);
    await putObject(name, recipient, at(HOUR));
    // 답장 기한(찍은 시각 + 24시간)이 지난 뒤 저장하려다 거부된다
    await db.setNow(at(26 * HOUR));
    expect(
      await pgErrorCode(
        db.as(recipient, (q) =>
          q.query('select public.submit_note_reply($1, $2, $3, null, $4)', [noteId, clientId, name, at(HOUR)]),
        ),
      ),
    ).toBe('P0001');

    await db.setNow(at(HOUR + 48 * HOUR + 60_000));
    await sweep();
    expect(await queued(name)).toBe(1);
  });

  it('#295: 저장이 거부된 기록 영상·썸네일은 올린 지 48시간이 지나면 정리 예약', async () => {
    await db.setNow(NOW);
    const owner = await db.createUser({ nickname: '기록이', onboarded: true });
    const gid = await makeGroup(db, owner);
    const cid = await makeChallenge(db, owner, { group_id: gid, goal_value: 4 });
    const rid = randomUUID();
    const video = `${gid}/${cid}/${rid}.mp4`;
    const thumb = `${gid}/${cid}/${rid}.jpg`;
    await putObject(video, owner, NOW);
    await putObject(thumb, owner, NOW);

    await db.setNow(at(48 * HOUR + 60_000));
    await sweep();
    expect(await queued(video)).toBe(1);
    expect(await queued(thumb)).toBe(1);
  });

  it('#295: 저장된 기록·답장이 가리키는 파일은 정리하지 않음', async () => {
    const { room, recipient, noteId } = await noteRoom();
    const clientId = randomUUID();
    const name = replyPath(room, noteId, recipient, clientId);
    await putObject(name, recipient, NOW);
    await db.setNow(at(60_000));
    await db.as(recipient, (q) =>
      q.query('select public.submit_note_reply($1, $2, $3, null, $4)', [noteId, clientId, name, at(60_000)]),
    );

    await db.setNow(NOW);
    const owner = await db.createUser({ nickname: '저장됨', onboarded: true });
    const gid = await makeGroup(db, owner);
    const cid = await makeChallenge(db, owner, { group_id: gid, goal_value: 4 });
    const rid = await recordAt(db, owner, cid, kst('2026-12-08 11:00'));
    const saved = (
      await db.admin.query<{ video_path: string; thumb_path: string }>(
        'select video_path, thumb_path from public.records where id = $1',
        [rid],
      )
    ).rows[0]!;
    await putObject(saved.video_path, owner, NOW);
    await putObject(saved.thumb_path, owner, NOW);

    await db.setNow(at(30 * 24 * HOUR));
    await sweep();
    expect(await queued(name)).toBe(0);
    expect(await queued(saved.video_path)).toBe(0);
    expect(await queued(saved.thumb_path)).toBe(0);
  });

  it('#295: 마지막으로 올린 지 48시간이 안 된 파일은 그대로', async () => {
    await db.setNow(NOW);
    const owner = await db.createUser({ nickname: '대기중', onboarded: true });
    const gid = await makeGroup(db, owner);
    const cid = await makeChallenge(db, owner, { group_id: gid, goal_value: 4 });
    const fresh = `${gid}/${cid}/${randomUUID()}.mp4`;
    const reuploaded = `${gid}/${cid}/${randomUUID()}.mp4`;
    await putObject(fresh, owner, at(HOUR));
    // 처음 올린 지는 오래됐지만 재시도로 최근에 덮어썼다
    await putObject(reuploaded, owner, at(-72 * HOUR), at(HOUR));

    await db.setNow(at(HOUR + 48 * HOUR - 60_000));
    await sweep();
    expect(await queued(fresh)).toBe(0);
    expect(await queued(reuploaded)).toBe(0);
  });

  it('#295: 두 번 실행해도 같은 경로를 한 번만 예약', async () => {
    await db.setNow(NOW);
    const owner = await db.createUser({ nickname: '중복', onboarded: true });
    const gid = await makeGroup(db, owner);
    const cid = await makeChallenge(db, owner, { group_id: gid, goal_value: 4 });
    const name = `${gid}/${cid}/${randomUUID()}.mp4`;
    await putObject(name, owner, NOW);

    await db.setNow(at(49 * HOUR));
    await sweep();
    await sweep();
    expect(await queued(name)).toBe(1);
  });

  it('#295: 방 폴더 통째로 지우기가 예약돼 있으면 그 안 파일은 따로 넣지 않음', async () => {
    await db.setNow(NOW);
    const owner = await db.createUser({ nickname: '폴더', onboarded: true });
    const gid = await makeGroup(db, owner);
    const cid = await makeChallenge(db, owner, { group_id: gid, goal_value: 4 });
    const name = `${gid}/${cid}/${randomUUID()}.mp4`;
    await putObject(name, owner, NOW);
    await db.admin.query(
      `insert into public.storage_deletions (bucket, path, is_prefix) values ('records', $1, true)`,
      [`${gid}/`],
    );

    await db.setNow(at(49 * HOUR));
    await sweep();
    expect(await queued(name)).toBe(0);
  });

  it('#295: records가 아닌 버킷의 파일은 건드리지 않음', async () => {
    await db.setNow(NOW);
    const owner = await db.createUser({ nickname: '다른버킷', onboarded: true });
    const name = `${owner}/${randomUUID()}.jpg`;
    await db.admin.query(
      `insert into storage.buckets (id, name) values ('chat-images', 'chat-images') on conflict (id) do nothing`,
    );
    await db.admin.query(
      `insert into storage.objects (bucket_id, name, owner, created_at, updated_at) values ('chat-images', $1, $2, $3, $3)`,
      [name, owner, NOW],
    );

    await db.setNow(at(49 * HOUR));
    await sweep();
    expect(
      (
        await db.admin.query<{ n: number }>('select count(*)::int as n from public.storage_deletions where path = $1', [
          name,
        ])
      ).rows[0]!.n,
    ).toBe(0);
  });

  it('#295: 앱 사용자는 정리 함수를 부를 수 없음', async () => {
    const uid = await db.createUser({ nickname: '일반', onboarded: true });
    expect(await pgErrorCode(db.as(uid, (q) => q.query('select public.queue_orphan_record_media()')))).toBe('42501');
    expect(await pgErrorCode(db.as(null, (q) => q.query('select public.queue_orphan_record_media()')))).toBe('42501');
  });

  it('#295: register_cron_jobs가 하루 1번 정리 작업을 더하고 기존 작업을 유지', () => {
    const dir = path.resolve(__dirname, '..', 'migrations');
    const file = fs.readdirSync(dir).find((f) => f.endsWith('_orphan_record_media.sql'));
    expect(file).toBeDefined();
    const src = fs.readFileSync(path.join(dir, file!), 'utf8').replace(/--[^\n]*/g, '');
    expect(src).toContain('create or replace function public.register_cron_jobs()');
    for (const name of [
      'send-push-every-minute',
      'notify-media-expiring',
      'purge-storage',
      'expire-record-media',
      'purge-old-reports',
      'retry-operator-notices',
      'challenge-alarm-tick',
    ]) {
      expect(src).toContain(`cron.schedule('${name}'`);
    }
    expect(src).toContain("cron.schedule('queue-orphan-record-media'");
    expect(src).toContain('return 8;');
    expect(src).not.toMatch(/https?:\/\//);
  });
});

/**
 * 예약과 삭제 사이에 행이 그 경로를 가리키게 되면 purge-storage가 지우지 않는다(#327).
 * purge-storage는 records 버킷 단건 경로를 지우기 직전에 이 함수로 다시 확인한다.
 */
describe('record_media_referenced', () => {
  const referenced = (p: string) =>
    db.asService((q) => q.query<{ r: boolean }>('select public.record_media_referenced($1) as r', [p]));

  it('#327: 기록 영상·썸네일, 쪽지 답장 영상이 가리키는 경로는 true, 아무도 안 가리키면 false', async () => {
    const { room, recipient, noteId } = await noteRoom();
    const clientId = randomUUID();
    const reply = replyPath(room, noteId, recipient, clientId);
    await putObject(reply, recipient, NOW);
    await db.setNow(at(60_000));
    await db.as(recipient, (q) =>
      q.query('select public.submit_note_reply($1, $2, $3, null, $4)', [noteId, clientId, reply, at(60_000)]),
    );

    await db.setNow(NOW);
    const owner = await db.createUser({ nickname: '다시확인', onboarded: true });
    const gid = await makeGroup(db, owner);
    const cid = await makeChallenge(db, owner, { group_id: gid, goal_value: 4 });
    const rid = await recordAt(db, owner, cid, kst('2026-12-08 11:00'));
    const saved = (
      await db.admin.query<{ video_path: string; thumb_path: string }>(
        'select video_path, thumb_path from public.records where id = $1',
        [rid],
      )
    ).rows[0]!;
    await putObject(saved.video_path, owner, NOW);
    await putObject(saved.thumb_path, owner, NOW);

    expect((await referenced(reply)).rows[0]!.r).toBe(true);
    expect((await referenced(saved.video_path)).rows[0]!.r).toBe(true);
    expect((await referenced(saved.thumb_path)).rows[0]!.r).toBe(true);
    expect((await referenced(`${gid}/${cid}/${randomUUID()}.mp4`)).rows[0]!.r).toBe(false);
  });

  it('#327: 다른 사람이 올린 파일 경로로 만든 행은 저장된 것으로 보지 않음', async () => {
    // A가 올린 파일(삭제·탈퇴로 정리 예약됨)의 기록 id를 같은 챌린지의 B가 다시 써서 행을 만들어도 지운다
    await db.setNow(NOW);
    const a = await db.createUser({ nickname: '올린이', onboarded: true });
    const gid = await makeGroup(db, a);
    const b = await addMember(db, gid, a, '다른이');
    const cid = await makeChallenge(db, a, { group_id: gid, goal_value: 4 });
    await db.as(b, (q) => q.query('select public.join_challenge($1)', [cid]));
    const rid = await recordAt(db, b, cid, kst('2026-12-08 11:00'));
    const saved = (
      await db.admin.query<{ video_path: string; thumb_path: string }>(
        'select video_path, thumb_path from public.records where id = $1',
        [rid],
      )
    ).rows[0]!;
    await putObject(saved.video_path, a, NOW);
    await putObject(saved.thumb_path, a, NOW);

    expect((await referenced(saved.video_path)).rows[0]!.r).toBe(false);
    expect((await referenced(saved.thumb_path)).rows[0]!.r).toBe(false);
  });

  it('#327: 앱 사용자는 확인 함수를 부를 수 없음', async () => {
    const uid = await db.createUser({ nickname: '일반2', onboarded: true });
    expect(await pgErrorCode(db.as(uid, (q) => q.query("select public.record_media_referenced('x')")))).toBe('42501');
    expect(await pgErrorCode(db.as(null, (q) => q.query("select public.record_media_referenced('x')")))).toBe('42501');
  });
});
