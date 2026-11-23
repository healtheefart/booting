/**
 * 영상 만료 예고(05-records, REC-R17). notify_media_expiring()은 모든 사용자를 훑으므로
 * 테스트마다 새 DB를 쓴다.
 */
import { createTestDb, pgErrorCode, type TestDb } from './helpers/db';
import { kst, makeChallenge, recordAt } from './helpers/fixtures';

let db: TestDb;
beforeEach(async () => {
  db = await createTestDb();
});
afterEach(async () => {
  await db.close();
});

// 기준 시각: 2026-11-23 10:00 KST. 만료(촬영 + 1년)가 2026-12-23 10:00 KST 이전이면 대상이다.
const NOW = kst('2026-11-23 10:00');

const notify = async (): Promise<number> =>
  db.asService(async (q) => {
    const r = await q.query<{ n: number }>('select public.notify_media_expiring() as n');
    return r.rows[0]!.n;
  });

/** 1년 전 챌린지에 기록을 남기는 사용자. 기록 id들을 돌려준다 */
async function seedOldRecords(capturedAts: string[]): Promise<{ uid: string; gid: string; ids: string[] }> {
  const uid = await db.createUser({ nickname: '엄마', onboarded: true });
  await db.setNow(kst('2025-11-01 10:00'));
  const gid = await db.seedGroup(uid, []);
  const cid = await makeChallenge(db, uid, { group_id: gid, start_date: '2025-11-01', end_date: '2026-01-31' });
  const ids: string[] = [];
  for (const at of capturedAts) ids.push(await recordAt(db, uid, cid, at));
  await db.setNow(NOW);
  return { uid, gid, ids };
}

describe('만료 예고', () => {
  it('REC-R17: 1년 - 29일 전 기록 2개, 1년 - 31일 전 1개 → n = 2, dayKey는 더 이른 기록의 day_key', async () => {
    // 같은 날 03:30과 05:00 KST: 4시 경계로 day_key가 2025-12-21, 2025-12-22로 나뉜다(둘 다 29일 뒤 만료).
    const { uid } = await seedOldRecords([
      kst('2025-12-22 05:00'),
      kst('2025-12-22 03:30'),
      kst('2025-12-24 12:00'), // 31일 뒤 만료 → 대상 아님
    ]);
    expect(await notify()).toBe(1);
    const rows = await db.outbox({ userId: uid });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      group_id: null,
      kind: 'media_expiring',
      message_id: null,
      title: '부팅',
      body: '영상 2개가 곧 사라져요. 필요하면 저장해 주세요',
      data: { kind: 'media_expiring', dayKey: '2025-12-21' },
      sent_at: null,
    });
  });

  it('REC-R17: 해당 영상이 없으면 행 없음', async () => {
    const { uid } = await seedOldRecords([kst('2025-12-24 12:00')]);
    await db.createUser({ onboarded: true }); // 기록이 없는 사용자
    expect(await notify()).toBe(0);
    expect(await db.outbox({ userId: uid })).toEqual([]);
    expect(await db.outbox()).toEqual([]);
  });

  it('REC-R17: media_expired_at·video_path null 기록은 세지 않음', async () => {
    const { uid, ids } = await seedOldRecords([
      kst('2025-12-01 12:00'),
      kst('2025-12-02 12:00'),
      kst('2025-12-03 12:00'),
    ]);
    await db.admin.query(`update public.records set media_expired_at = $2 where id = $1`, [ids[0], NOW]);
    await db.admin.query(`update public.records set video_path = null where id = $1`, [ids[1]]);
    expect(await notify()).toBe(1);
    const rows = await db.outbox({ userId: uid });
    expect(rows.map((r) => [r.body, r.data])).toEqual([
      ['영상 1개가 곧 사라져요. 필요하면 저장해 주세요', { kind: 'media_expiring', dayKey: '2025-12-03' }],
    ]);
  });

  it('REC-R17: 같은 달 두 번 실행해도 outbox 1건, 다음 달에는 다시 1건', async () => {
    const { uid } = await seedOldRecords([kst('2025-12-22 12:00')]);
    expect(await notify()).toBe(1);
    expect(await notify()).toBe(0);

    // 보낸 media_expiring 행은 claim 정리에서 40일 동안 남으므로(chat·activity는 1일) 같은 KST 달에는 다시 넣지 않는다.
    await db.asService((q) => q.query('select * from public.claim_push_batch()'));
    await db.setNow(kst('2026-11-30 23:59'));
    await db.asService((q) => q.query('select * from public.claim_push_batch()'));
    expect(await notify()).toBe(0);
    expect((await db.outbox({ userId: uid })).length).toBe(1);

    await db.setNow(kst('2026-12-01 10:00'));
    expect(await notify()).toBe(1);
    expect((await db.outbox({ userId: uid })).length).toBe(2);
  });

  it('REC-R17: chat_muted와 무관하게 생성', async () => {
    const { uid, gid } = await seedOldRecords([kst('2025-12-22 12:00')]);
    await db.admin.query('update public.group_members set chat_muted = true where group_id = $1 and user_id = $2', [
      gid,
      uid,
    ]);
    expect(await notify()).toBe(1);
    expect((await db.outbox({ userId: uid })).map((r) => r.kind)).toEqual(['media_expiring']);
  });

  it('REC-R17: 그룹을 나갔어도 본인 영상이면 예고', async () => {
    const { uid, gid } = await seedOldRecords([kst('2025-12-22 12:00')]);
    // 마지막 멤버가 나가면 그룹이 지워지므로 멤버를 하나 둔 채 나간 상태로 만든다.
    await db.admin.query('update public.group_members set left_at = $3 where group_id = $1 and user_id = $2', [
      gid,
      uid,
      NOW,
    ]);
    expect(await notify()).toBe(1);
  });

  it('AUTH-R10: authenticated는 실행 권한 없음', async () => {
    const uid = await db.createUser({ onboarded: true });
    expect(await pgErrorCode(db.as(uid, (q) => q.query('select public.notify_media_expiring()')))).toBe('42501');
    expect(await pgErrorCode(db.as(null, (q) => q.query('select public.notify_media_expiring()')))).toBe('42501');
  });
});
