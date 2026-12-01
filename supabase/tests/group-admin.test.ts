import { createTestDb, expectPgError, pgErrorCode, type TestDb } from './helpers/db';
import { acceptInvite, addMember, makeChallenge, makeGroup, makeInvite } from './helpers/fixtures';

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
const call = (uid: string, sql: string, args: unknown[]) => db.as(uid, (q) => q.query(sql, args));

const rename = (uid: string, gid: string, name: string) => call(uid, 'select public.rename_group($1, $2)', [gid, name]);
const kick = (uid: string, gid: string, target: string) =>
  call(uid, 'select public.kick_member($1, $2)', [gid, target]);
const transfer = (uid: string, gid: string, target: string) =>
  call(uid, 'select public.transfer_owner($1, $2)', [gid, target]);
const unban = (uid: string, gid: string, target: string) =>
  call(uid, 'select public.unban_member($1, $2)', [gid, target]);

async function setup() {
  const owner = await onboarded('방장');
  const gid = await makeGroup(db, owner);
  const member = await addMember(db, gid, owner, '멤버');
  return { owner, gid, member };
}

describe('owner 권한', () => {
  it('GRP-R12: member의 rename_group·kick_member·delete_group은 not_owner', async () => {
    const { owner, gid, member } = await setup();
    await expectPgError(rename(member, gid, '새 이름'), 'not_owner');
    await expectPgError(kick(member, gid, owner), 'not_owner');
    await expectPgError(call(member, 'select public.delete_group($1)', [gid]), 'not_owner');
  });

  it('GRP-R12: member의 transfer_owner·unban_member는 not_owner', async () => {
    const { owner, gid, member } = await setup();
    await expectPgError(transfer(member, gid, member), 'not_owner');
    await expectPgError(unban(member, gid, owner), 'not_owner');
  });

  it('GRP-R12: 멤버가 아닌 사람은 not_member', async () => {
    const { gid, member } = await setup();
    const outsider = await onboarded();
    await expectPgError(rename(outsider, gid, 'x'), 'not_member');
    await expectPgError(kick(outsider, gid, member), 'not_member');
  });

  it('GRP-R12: member도 create_invite 가능', async () => {
    const { gid, member } = await setup();
    expect(await makeInvite(db, member, gid)).toMatch(/^[0-9A-Za-z]{12}$/);
  });

  it('GRP-R12: owner는 이름을 바꾼다(공백 정리)', async () => {
    const { owner, gid } = await setup();
    await rename(owner, gid, '  새 이름  ');
    const r = await db.admin.query<{ name: string }>('select name from public.groups where id = $1', [gid]);
    expect(r.rows[0]?.name).toBe('새 이름');
  });

  it('GRP-R17: rename_group 21자 거부', async () => {
    const { owner, gid } = await setup();
    await expectPgError(rename(owner, gid, '가'.repeat(21)), 'invalid_group_name');
    await expectPgError(rename(owner, gid, '   '), 'invalid_group_name');
    await rename(owner, gid, '가'.repeat(20));
  });

  it('GRP-R12: 로그인하지 않으면 관리 RPC 불가', async () => {
    const { gid, member } = await setup();
    expect(await pgErrorCode(db.as(null, (q) => q.query('select public.rename_group($1, $2)', [gid, 'x'])))).toBe(
      '42501',
    );
    expect(await pgErrorCode(db.as(null, (q) => q.query('select public.kick_member($1, $2)', [gid, member])))).toBe(
      '42501',
    );
  });
});

describe('멤버 내보내기', () => {
  it("GRP-R13: kick 후 left_at 설정, '님을 내보냈어요' 메시지, 내보낸 사람의 messages·records 남음", async () => {
    const { owner, gid, member } = await setup();
    const ch = await makeChallenge(db, owner, { group_id: gid });
    await call(member, 'select public.join_challenge($1)', [ch]);
    await db.insertRecord(member, ch, { capturedAt: new Date().toISOString() });
    await db.admin.query(
      `insert into public.messages (group_id, sender_id, type, body) values ($1, $2, 'text', '안녕')`,
      [gid, member],
    );
    await kick(owner, gid, member);
    const m = await db.admin.query<{ left_at: string | null; role: string }>(
      'select left_at, role from public.group_members where group_id = $1 and user_id = $2',
      [gid, member],
    );
    expect(m.rows[0]?.left_at).not.toBeNull();
    expect(m.rows[0]?.role).toBe('member');
    const sys = await db.admin.query<{ body: string; ref_type: string; ref_id: string; system_kind: string }>(
      `select body, ref_type, ref_id::text as ref_id, system_kind from public.messages
        where group_id = $1 and type = 'system' and body like '%내보냈어요'`,
      [gid],
    );
    expect(sys.rows).toEqual([
      { body: '멤버님을 내보냈어요', ref_type: 'member', ref_id: member, system_kind: 'notice' },
    ]);
    const kept = await db.admin.query<{ n: number }>(
      `select (select count(*) from public.messages where sender_id = $1 and type = 'text')
            + (select count(*) from public.records where user_id = $1)::int as n`,
      [member],
    );
    expect(Number(kept.rows[0]?.n)).toBe(2);
  });

  it('GRP-R13: 자기 자신 kick은 cannot_kick_self', async () => {
    const { owner, gid } = await setup();
    await expectPgError(kick(owner, gid, owner), 'cannot_kick_self');
  });

  it('GRP-R13: 현재 멤버가 아닌 대상은 not_member', async () => {
    const { owner, gid } = await setup();
    await expectPgError(kick(owner, gid, await onboarded()), 'not_member');
  });
});

describe('그룹 삭제', () => {
  it("GRP-R14: delete_group 후 groups·messages·challenges·records 0행, storage_deletions에 '{gid}/' is_prefix true", async () => {
    const { owner, gid, member } = await setup();
    const ch = await makeChallenge(db, owner, { group_id: gid });
    await call(member, 'select public.join_challenge($1)', [ch]);
    await db.insertRecord(member, ch, { capturedAt: new Date().toISOString() });
    await call(owner, 'select public.delete_group($1)', [gid]);
    const n = await db.admin.query<{ n: number }>(
      `select (select count(*) from public.groups where id = $1)
            + (select count(*) from public.messages where group_id = $1)
            + (select count(*) from public.challenges where group_id = $1)
            + (select count(*) from public.records where challenge_id = $2)::int as n`,
      [gid, ch],
    );
    expect(Number(n.rows[0]?.n)).toBe(0);
    const d = await db.admin.query<{ bucket: string; path: string; is_prefix: boolean }>(
      'select bucket, path, is_prefix from public.storage_deletions where path = $1 order by bucket',
      [`${gid}/`],
    );
    expect(d.rows).toEqual([
      { bucket: 'chat-images', path: `${gid}/`, is_prefix: true },
      { bucket: 'records', path: `${gid}/`, is_prefix: true },
    ]);
  });

  it('GRP-R14: authenticated는 delete_group_rows를 실행할 수 없음', async () => {
    const { owner, gid } = await setup();
    expect(await pgErrorCode(call(owner, 'select public.delete_group_rows($1)', [gid]))).toBe('42501');
    expect(await pgErrorCode(db.as(null, (q) => q.query('select public.delete_group_rows($1)', [gid])))).toBe('42501');
  });

  it('GRP-R12: authenticated는 lock_group_as_owner를 실행할 수 없음', async () => {
    const { owner, gid } = await setup();
    expect(await pgErrorCode(call(owner, 'select public.lock_group_as_owner($1)', [gid]))).toBe('42501');
    expect(await pgErrorCode(db.as(null, (q) => q.query('select public.lock_group_as_owner($1)', [gid])))).toBe(
      '42501',
    );
  });

  it('GRP-R14: 삭제 뒤 다른 멤버는 그룹을 못 본다', async () => {
    const { owner, gid, member } = await setup();
    await call(owner, 'select public.delete_group($1)', [gid]);
    const r = await db.as(member, (q) => q.query('select 1 from public.groups where id = $1', [gid]));
    expect(r.rows).toHaveLength(0);
    await expectPgError(call(member, 'select public.delete_group($1)', [gid]), 'not_member');
  });

  it('GRP-R10: 마지막 멤버 leave_group도 delete_group_rows를 거쳐 접두사 등록', async () => {
    const owner = await onboarded();
    const gid = await makeGroup(db, owner);
    await call(owner, 'select public.leave_group($1)', [gid]);
    const d = await db.admin.query<{ bucket: string }>(
      'select bucket from public.storage_deletions where path = $1 and is_prefix order by bucket',
      [`${gid}/`],
    );
    expect(d.rows).toEqual([{ bucket: 'chat-images' }, { bucket: 'records' }]);
    expect((await db.admin.query('select 1 from public.groups where id = $1', [gid])).rows).toHaveLength(0);
  });
});

describe('owner 위임', () => {
  it('GRP-R15: transfer_owner 후 역할이 바뀌고 owner 1명', async () => {
    const { owner, gid, member } = await setup();
    const count = async () =>
      Number(
        (
          await db.admin.query<{ n: number }>(
            `select count(*) as n from public.messages where group_id = $1 and type = 'system'`,
            [gid],
          )
        ).rows[0]?.n,
      );
    const before = await count();
    await transfer(owner, gid, member);
    const r = await db.admin.query<{ user_id: string; role: string }>(
      'select user_id::text as user_id, role from public.group_members where group_id = $1',
      [gid],
    );
    const roles = Object.fromEntries(r.rows.map((x) => [x.user_id, x.role]));
    expect(roles[owner]).toBe('member');
    expect(roles[member]).toBe('owner');
    expect(r.rows.filter((x) => x.role === 'owner')).toHaveLength(1);
    // 직접 위임은 system 메시지를 남기지 않는다(자동 승계만 남김)
    expect(await count()).toBe(before);
  });

  it('GRP-R15: 위임 후 이전 owner의 kick_member는 not_owner', async () => {
    const { owner, gid, member } = await setup();
    await transfer(owner, gid, member);
    await expectPgError(kick(owner, gid, member), 'not_owner');
  });

  it('GRP-R15: 나간 사람에게 위임은 not_member', async () => {
    const { owner, gid, member } = await setup();
    await call(member, 'select public.leave_group($1)', [gid]);
    await expectPgError(transfer(owner, gid, member), 'not_member');
  });

  it('GRP-R15: 자기 자신에게 위임은 아무것도 바꾸지 않는다', async () => {
    const { owner, gid } = await setup();
    await transfer(owner, gid, owner);
    const r = await db.admin.query<{ role: string }>(
      'select role from public.group_members where group_id = $1 and user_id = $2',
      [gid, owner],
    );
    expect(r.rows[0]?.role).toBe('owner');
  });
});

describe('내보낸 멤버 차단', () => {
  it('GRP-R20: kick한 사람이 만료 전 초대로 accept_invite는 banned_from_group', async () => {
    const { owner, gid, member } = await setup();
    const code = await makeInvite(db, owner, gid);
    await kick(owner, gid, member);
    await expectPgError(call(member, 'select public.accept_invite($1)', [code]), 'banned_from_group');
  });

  it('GRP-R20: unban_member 후 같은 초대로 들어옴', async () => {
    const { owner, gid, member } = await setup();
    const code = await makeInvite(db, owner, gid);
    await kick(owner, gid, member);
    await unban(owner, gid, member);
    expect(await acceptInvite(db, member, code)).toBe(gid);
  });

  it('GRP-R20: list_group_bans는 owner만, member는 not_owner', async () => {
    const { owner, gid, member } = await setup();
    const other = await addMember(db, gid, owner, '다른멤버');
    await kick(owner, gid, member);
    const r = await db.as(owner, (q) =>
      q.query<{ user_id: string; nickname: string; avatar_url: string | null; banned_at: string }>(
        'select * from public.list_group_bans($1)',
        [gid],
      ),
    );
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]?.user_id).toBe(member);
    expect(r.rows[0]?.nickname).toBe('멤버');
    expect(r.rows[0]?.banned_at).toBeTruthy();
    await expectPgError(
      db.as(other, (q) => q.query('select * from public.list_group_bans($1)', [gid])),
      'not_owner',
    );
  });

  it('GRP-R20: 해제하면 목록에서 사라진다', async () => {
    const { owner, gid, member } = await setup();
    await kick(owner, gid, member);
    await unban(owner, gid, member);
    const r = await db.as(owner, (q) => q.query('select * from public.list_group_bans($1)', [gid]));
    expect(r.rows).toHaveLength(0);
  });
});

describe('챙겨주기가 있는 그룹 관리', () => {
  const T0 = Date.parse('2026-11-24T00:00:00.000Z');
  const setMin = (m: number) => db.setNow(new Date(T0 + m * 60_000).toISOString());
  const sendCare = (sender: string, gid: string, receiver: string) =>
    db.as(sender, async (q) => {
      const r = await q.query<{ id: string }>(
        `select reminder_id::text as id from public.send_care($1, $2, '약 드세요', null, 10, 3)`,
        [gid, receiver],
      );
      return r.rows[0]!.id;
    });
  const tick = () => db.asService((q) => q.query('select public.care_tick()'));
  const careOutbox = async (uid: string) =>
    (await db.outbox({ userId: uid })).filter((r) => r.kind === 'care_reminder').length;

  it('GRP-R13: sending 챙겨주기가 있는 멤버를 kick하면 그 챙겨주기가 끝나고 더 보내지 않음', async () => {
    await setMin(0);
    const { owner, gid, member } = await setup();
    const stay = await addMember(db, gid, owner, '남는멤버');
    const toMember = await sendCare(owner, gid, member);
    const fromMember = await sendCare(member, gid, owner);
    await sendCare(owner, gid, stay); // 대조: 남는 멤버의 챙겨주기는 계속 다시 알린다
    const before = await db.admin.query<{ status: string }>(
      'select status from public.care_reminders where id = any($1::uuid[])',
      [[toMember, fromMember]],
    );
    expect(before.rows.map((r) => r.status)).toEqual(['sending', 'sending']);
    const memberBefore = await careOutbox(member);
    const ownerBefore = await careOutbox(owner);
    const stayBefore = await careOutbox(stay);

    await kick(owner, gid, member);

    const st = await db.admin.query<{ id: string; status: string }>(
      'select id::text, status from public.care_reminders where id = any($1::uuid[]) order by id',
      [[toMember, fromMember]],
    );
    expect(st.rows.map((r) => r.status)).toEqual(['canceled', 'canceled']);
    for (const m of [10, 20, 30]) {
      await setMin(m);
      await tick();
    }
    expect(await careOutbox(member)).toBe(memberBefore);
    expect(await careOutbox(owner)).toBe(ownerBefore);
    expect(await careOutbox(stay)).toBeGreaterThan(stayBefore); // tick이 실제로 돌았음
  });

  it('GRP-R14: sending 챙겨주기가 있는 그룹을 delete_group하면 care_reminders 0행', async () => {
    await setMin(0);
    const { owner, gid, member } = await setup();
    await sendCare(owner, gid, member);
    await sendCare(member, gid, owner);
    const before = await db.admin.query<{ status: string }>(
      'select status from public.care_reminders where group_id = $1',
      [gid],
    );
    expect(before.rows.map((r) => r.status)).toEqual(['sending', 'sending']);
    // 대조: 다른 그룹의 챙겨주기는 계속 다시 알린다(tick이 실제로 도는지 확인)
    const other = await onboarded('다른그룹멤버');
    const gid2 = await db.seedGroup(owner, [other], '다른그룹');
    await sendCare(owner, gid2, other);

    await call(owner, 'select public.delete_group($1)', [gid]);
    // 아직 보내지 않은 outbox 행은 그룹과 함께 지워질 수 있으므로 삭제 직후를 기준으로 본다
    const memberBefore = await careOutbox(member);
    const ownerBefore = await careOutbox(owner);
    const otherBefore = await careOutbox(other);

    const left = await db.admin.query('select 1 from public.care_reminders where group_id = $1', [gid]);
    expect(left.rows).toHaveLength(0);
    for (const m of [10, 20, 30]) {
      await setMin(m);
      await tick();
    }
    expect(await careOutbox(member)).toBe(memberBefore);
    expect(await careOutbox(owner)).toBe(ownerBefore);
    expect(await careOutbox(other)).toBeGreaterThan(otherBefore); // tick이 실제로 돌았음
  });
});
