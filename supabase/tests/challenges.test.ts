import { createTestDb, expectPgError, pgErrorCode, type TestDb } from './helpers/db';
import { addMember, makeChallenge, makeGroup, type ChallengeInput } from './helpers/fixtures';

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

async function setup() {
  const owner = await onboarded('만든이');
  const gid = await makeGroup(db, owner);
  return { owner, gid };
}

const numberField = (key = 'amount', required = true) => ({ key, label: '금액', kind: 'number', unit: '원', required });

const create = (uid: string, p: ChallengeInput) => makeChallenge(db, uid, p);

describe('create_challenge', () => {
  it('CHL-R1: 생성 시 만든 사람이 참여자이고 created_by가 채워진다', async () => {
    const { owner, gid } = await setup();
    const cid = await create(owner, { group_id: gid });
    const c = await db.admin.query<{ created_by: string; group_id: string }>(
      'select created_by::text as created_by, group_id::text as group_id from public.challenges where id = $1',
      [cid],
    );
    expect(c.rows).toEqual([{ created_by: owner, group_id: gid }]);
    const p = await db.admin.query<{ user_id: string }>(
      'select user_id::text as user_id from public.challenge_participants where challenge_id = $1',
      [cid],
    );
    expect(p.rows).toEqual([{ user_id: owner }]);
  });

  it("CHL-R1: 생성하면 '{닉네임}님이 '{title}' 챌린지를 만들었어요' system 메시지(ref_type challenge)", async () => {
    const { owner, gid } = await setup();
    const cid = await create(owner, { group_id: gid, title: '물 2L' });
    const m = await db.admin.query(
      `select body, ref_type, ref_id::text as ref_id, system_kind from public.messages where group_id = $1 and ref_type = 'challenge'`,
      [gid],
    );
    expect(m.rows).toEqual([
      { body: "만든이님이 '물 2L' 챌린지를 만들었어요", ref_type: 'challenge', ref_id: cid, system_kind: 'notice' },
    ]);
  });

  it('CHL-R1: end<start 거부(invalid_challenge), 같은 날은 허용', async () => {
    // 종료일이 오늘보다 앞이면 challenge_end_in_past(CHL-R25)라서, 시각을 그 날짜 전으로 맞춘다
    await db.setNow('2026-11-05T03:00:00Z');
    const { owner, gid } = await setup();
    await expectPgError(
      create(owner, { group_id: gid, start_date: '2026-11-10', end_date: '2026-11-09' }),
      'invalid_challenge',
    );
    await create(owner, { group_id: gid, start_date: '2026-11-10', end_date: '2026-11-10' });
  });

  it('CHL-R1: 제목 공백만·날짜 형식 오류·알 수 없는 타입은 invalid_challenge', async () => {
    const { owner, gid } = await setup();
    await expectPgError(create(owner, { group_id: gid, title: '   ' }), 'invalid_challenge');
    await expectPgError(create(owner, { group_id: gid, start_date: '2026-13-40' }), 'invalid_challenge');
    await expectPgError(create(owner, { group_id: gid, type: 'bet' as 'proof' }), 'invalid_challenge');
  });

  it('CHL-R1: 제목은 공백 포함 20자까지(RPC·제약), 21자는 invalid_challenge', async () => {
    const { owner, gid } = await setup();
    const ok = await create(owner, { group_id: gid, title: '가 '.repeat(9) + '나다' });
    await create(owner, { group_id: gid, title: '💪'.repeat(20) });
    await expectPgError(create(owner, { group_id: gid, title: '가'.repeat(21) }), 'invalid_challenge');
    await expect(
      db.admin.query(`update public.challenges set title = $2 where id = $1`, [ok, '가'.repeat(21)]),
    ).rejects.toThrow();
  });

  it('CHL-R1: 비멤버 create_challenge는 not_member', async () => {
    const { gid } = await setup();
    await expectPgError(create(await onboarded(), { group_id: gid }), 'not_member');
  });

  it('CHL-R1: 앱에서 challenges·challenge_fields·challenge_participants에 직접 쓸 수 없다', async () => {
    const { owner, gid } = await setup();
    const cid = await create(owner, { group_id: gid });
    const tries = [
      `insert into public.challenges (group_id, created_by, type, title, start_date, end_date, goal_value) values ('${gid}', '${owner}', 'proof', 'x', '2026-11-01', '2026-11-02', 1)`,
      `insert into public.challenge_fields (challenge_id, key, label, kind, required) values ('${cid}', 'k', '라벨', 'text', false)`,
      `insert into public.challenge_participants (challenge_id, user_id) values ('${cid}', '${owner}')`,
    ];
    for (const sql of tries) {
      expect({ sql, code: await pgErrorCode(db.as(owner, (q) => q.query(sql))) }).toEqual({ sql, code: '42501' });
    }
    const upd = await db.as(owner, (q) => q.query(`update public.challenges set title = '바꿈' where id = $1`, [cid]));
    expect(upd.affectedRows).toBe(0);
    const del = await db.as(owner, (q) => q.query('delete from public.challenges where id = $1', [cid]));
    expect(del.affectedRows).toBe(0);
  });

  it('CHL-R2: proof goal 없음·0·소수 거부, budget 0 거부, accumulate goal 0 거부', async () => {
    const { owner, gid } = await setup();
    await expectPgError(create(owner, { group_id: gid, goal_value: null }), 'invalid_challenge');
    await expectPgError(create(owner, { group_id: gid, goal_value: 0 }), 'invalid_challenge');
    await expectPgError(create(owner, { group_id: gid, goal_value: 2.5 }), 'invalid_challenge');
    await expectPgError(
      create(owner, {
        group_id: gid,
        type: 'budget',
        goal_value: null,
        budget_amount: 0,
        fields: [numberField()],
        metric_field_key: 'amount',
      }),
      'invalid_challenge',
    );
    await expectPgError(
      create(owner, {
        group_id: gid,
        type: 'accumulate',
        goal_value: 0,
        fields: [numberField('km')],
        metric_field_key: 'km',
      }),
      'invalid_challenge',
    );
    await create(owner, {
      group_id: gid,
      type: 'accumulate',
      goal_value: 42.195,
      fields: [numberField('km')],
      metric_field_key: 'km',
    });
  });

  it('CHL-R2: 타입별 check 제약이 직접 쓰기도 막는다', async () => {
    const { owner, gid } = await setup();
    const code = await pgErrorCode(
      db.admin.query(
        `insert into public.challenges (group_id, created_by, type, title, start_date, end_date, budget_amount) values ($1, $2, 'budget', 'x', '2026-11-01', '2026-11-02', 0)`,
        [gid, owner],
      ),
    );
    expect(code).toBe('23514');
  });

  it('CHL-R3: 항목은 sort_order 순서로 저장되고 options가 남는다', async () => {
    const { owner, gid } = await setup();
    const cid = await create(owner, {
      group_id: gid,
      fields: [
        { key: 'menu', label: '메뉴', kind: 'select', options: ['커피', '차'], required: true },
        { key: 'memo', label: '메모', kind: 'text', required: false },
        { key: 'done', label: '했나요', kind: 'boolean', required: false },
      ],
    });
    const f = await db.admin.query(
      'select key, kind, options, required, sort_order from public.challenge_fields where challenge_id = $1 order by sort_order',
      [cid],
    );
    expect(f.rows).toEqual([
      { key: 'menu', kind: 'select', options: ['커피', '차'], required: true, sort_order: 0 },
      { key: 'memo', kind: 'text', options: null, required: false, sort_order: 1 },
      { key: 'done', kind: 'boolean', options: null, required: false, sort_order: 2 },
    ]);
  });

  it('CHL-R3: select 선택지 0개·중복 선택지·알 수 없는 kind·같은 key 두 번은 invalid_fields', async () => {
    const { owner, gid } = await setup();
    await expectPgError(
      create(owner, {
        group_id: gid,
        fields: [{ key: 'm', label: '메뉴', kind: 'select', options: [], required: true }],
      }),
      'invalid_fields',
    );
    await expectPgError(
      create(owner, {
        group_id: gid,
        fields: [{ key: 'm', label: '메뉴', kind: 'select', options: ['a', 'a'], required: true }],
      }),
      'invalid_fields',
    );
    await expectPgError(
      create(owner, { group_id: gid, fields: [{ key: 'm', label: '메뉴', kind: 'photo', required: true }] }),
      'invalid_fields',
    );
    await expectPgError(
      create(owner, {
        group_id: gid,
        fields: [
          { key: 'm', label: '하나', kind: 'text', required: true },
          { key: 'm', label: '둘', kind: 'text', required: true },
        ],
      }),
      'invalid_fields',
    );
  });

  it('CHL-R4: budget인데 metric 없음·text metric·선택 metric 거부(invalid_metric)', async () => {
    const { owner, gid } = await setup();
    const base = { group_id: gid, type: 'budget' as const, goal_value: null, budget_amount: 50000 };
    await expectPgError(create(owner, { ...base, fields: [numberField()] }), 'invalid_metric');
    await expectPgError(
      create(owner, {
        ...base,
        fields: [{ key: 'memo', label: '메모', kind: 'text', required: true }],
        metric_field_key: 'memo',
      }),
      'invalid_metric',
    );
    await expectPgError(
      create(owner, { ...base, fields: [numberField('amount', false)], metric_field_key: 'amount' }),
      'invalid_metric',
    );
    await expectPgError(
      create(owner, { ...base, fields: [numberField()], metric_field_key: 'nope' }),
      'invalid_metric',
    );
  });

  it('CHL-R4: accumulate도 metric 없음·text metric 거부(invalid_metric)', async () => {
    const { owner, gid } = await setup();
    const base = { group_id: gid, type: 'accumulate' as const, goal_value: 100 };
    await expectPgError(create(owner, { ...base, fields: [numberField('km')] }), 'invalid_metric');
    await expectPgError(
      create(owner, {
        ...base,
        fields: [{ key: 'memo', label: '메모', kind: 'text', required: true }],
        metric_field_key: 'memo',
      }),
      'invalid_metric',
    );
  });

  it('CHL-R4: budget은 metric_field_id가 그 숫자 항목을 가리키고, proof는 metric 없이 저장된다', async () => {
    const { owner, gid } = await setup();
    const cid = await create(owner, {
      group_id: gid,
      type: 'budget',
      goal_value: null,
      budget_amount: 50000,
      fields: [{ key: 'menu', label: '메뉴', kind: 'text', required: false }, numberField()],
      metric_field_key: 'amount',
    });
    const r = await db.admin.query<{ key: string }>(
      'select f.key from public.challenges c join public.challenge_fields f on f.id = c.metric_field_id where c.id = $1',
      [cid],
    );
    expect(r.rows).toEqual([{ key: 'amount' }]);
    const proof = await create(owner, { group_id: gid });
    const p = await db.admin.query('select metric_field_id from public.challenges where id = $1', [proof]);
    expect(p.rows).toEqual([{ metric_field_id: null }]);
  });

  it('CHL-R5/R18: per_day 31·0 거부, interval 25 거부, 알 수 없는 mode 거부, 경계값 허용', async () => {
    const { owner, gid } = await setup();
    for (const record_limit of [
      { mode: 'per_day', value: 31 },
      { mode: 'per_day', value: 0 },
      { mode: 'per_day', value: 1.5 },
      { mode: 'interval', value: 25 },
      { mode: 'interval', value: null },
      { mode: 'weekly', value: 1 },
    ]) {
      await expectPgError(create(owner, { group_id: gid, record_limit }), 'invalid_challenge');
    }
    for (const record_limit of [{ mode: 'per_day', value: 30 }, { mode: 'interval', value: 24 }, { mode: 'none' }]) {
      await create(owner, { group_id: gid, record_limit });
    }
  });

  it('CHL-R5: record_limit check 제약이 직접 쓰기도 막는다', async () => {
    const { owner, gid } = await setup();
    const code = await pgErrorCode(
      db.admin.query(
        `insert into public.challenges (group_id, created_by, type, title, start_date, end_date, goal_value, record_limit)
         values ($1, $2, 'proof', 'x', '2026-11-01', '2026-11-02', 1, '{"mode":"per_day","value":31}')`,
        [gid, owner],
      ),
    );
    expect(code).toBe('23514');
  });

  it('CHL-R18: 항목 6개 거부, 라벨 21자 거부, 선택지 11개 거부', async () => {
    const { owner, gid } = await setup();
    const six = Array.from({ length: 6 }, (_, i) => ({
      key: `f${i}`,
      label: `항목${i}`,
      kind: 'text',
      required: false,
    }));
    await expectPgError(create(owner, { group_id: gid, fields: six }), 'invalid_fields');
    await expectPgError(
      create(owner, { group_id: gid, fields: [{ key: 'a', label: '가'.repeat(21), kind: 'text', required: false }] }),
      'invalid_fields',
    );
    await expectPgError(
      create(owner, {
        group_id: gid,
        fields: [
          {
            key: 's',
            label: '고르기',
            kind: 'select',
            options: Array.from({ length: 11 }, (_, i) => `o${i}`),
            required: true,
          },
        ],
      }),
      'invalid_fields',
    );
    await create(owner, { group_id: gid, fields: six.slice(0, 5) });
  });

  it('CHL-R18: challenge_fields 5개 상한 트리거와 라벨 check가 직접 쓰기도 막는다', async () => {
    const { owner, gid } = await setup();
    const five = Array.from({ length: 5 }, (_, i) => ({
      key: `f${i}`,
      label: `항목${i}`,
      kind: 'text',
      required: false,
    }));
    const cid = await create(owner, { group_id: gid, fields: five });
    await expectPgError(
      db.admin.query(
        `insert into public.challenge_fields (challenge_id, key, label, kind, required) values ($1, 'f9', '여섯', 'text', false)`,
        [cid],
      ),
      'invalid_fields',
    );
    const cid2 = await create(owner, { group_id: gid });
    const code = await pgErrorCode(
      db.admin.query(
        `insert into public.challenge_fields (challenge_id, key, label, kind, required) values ($1, 'x', $2, 'text', false)`,
        [cid2, '가'.repeat(21)],
      ),
    );
    expect(code).toBe('23514');
  });

  it('CHL-R14: icon 17자 거부(RPC·제약), 16자 이하 허용, 없어도 됨', async () => {
    const { owner, gid } = await setup();
    await expectPgError(create(owner, { group_id: gid, icon: 'a'.repeat(17) }), 'invalid_challenge');
    const ok = await create(owner, { group_id: gid, icon: '💪' });
    const none = await create(owner, { group_id: gid, icon: null });
    const r = await db.admin.query(
      'select icon from public.challenges where id = any($1::uuid[]) order by icon nulls last',
      [[ok, none]],
    );
    expect(r.rows).toEqual([{ icon: '💪' }, { icon: null }]);
    const code = await pgErrorCode(
      db.admin.query(`update public.challenges set icon = $2 where id = $1`, [ok, 'a'.repeat(17)]),
    );
    expect(code).toBe('23514');
  });

  it('CHL-R15: ranking_enabled 기본 false, 켜서 만들 수 있다', async () => {
    const { owner, gid } = await setup();
    const off = await create(owner, { group_id: gid });
    const on = await create(owner, { group_id: gid, ranking_enabled: true });
    const r = await db.admin.query<{ id: string; ranking_enabled: boolean }>(
      'select id::text as id, ranking_enabled from public.challenges where id = any($1::uuid[])',
      [[off, on]],
    );
    expect(Object.fromEntries(r.rows.map((x) => [x.id, x.ranking_enabled]))).toEqual({ [off]: false, [on]: true });
  });
});

describe('참여', () => {
  it('CHL-R6/R16: 진행 중 챌린지 중간 참여, 취소 후 재참여', async () => {
    await db.setNow('2026-11-15T03:00:00Z');
    const { owner, gid } = await setup();
    const m = await addMember(db, gid, owner);
    const cid = await create(owner, { group_id: gid, start_date: '2026-11-01', end_date: '2026-11-30' });
    const count = async () =>
      (
        await db.admin.query<{ n: number }>(
          'select count(*)::int as n from public.challenge_participants where challenge_id = $1 and user_id = $2',
          [cid, m],
        )
      ).rows[0]?.n;
    await db.as(m, (q) => q.query('select public.join_challenge($1)', [cid]));
    expect(await count()).toBe(1);
    await db.as(m, (q) => q.query('select public.join_challenge($1)', [cid])); // 두 번 눌러도 한 행
    expect(await count()).toBe(1);
    await db.as(m, (q) => q.query('select public.leave_challenge($1)', [cid]));
    expect(await count()).toBe(0);
    await db.as(m, (q) => q.query('select public.join_challenge($1)', [cid]));
    expect(await count()).toBe(1);
  });

  it('CHL-R6: 시작 전 챌린지에도 참여할 수 있다', async () => {
    await db.setNow('2026-11-15T03:00:00Z');
    const { owner, gid } = await setup();
    const m = await addMember(db, gid, owner);
    const cid = await create(owner, { group_id: gid, start_date: '2026-12-01', end_date: '2026-12-31' });
    await db.as(m, (q) => q.query('select public.join_challenge($1)', [cid]));
  });

  it('CHL-R17: 종료된 챌린지 join은 challenge_ended(종료일 다음 날 04:00 KST부터)', async () => {
    // 지난 종료일로는 만들 수 없어서(CHL-R25) 종료 전 시각에 만든다
    await db.setNow('2026-11-05T03:00:00Z');
    const { owner, gid } = await setup();
    const m = await addMember(db, gid, owner);
    const cid = await create(owner, { group_id: gid, start_date: '2026-11-01', end_date: '2026-11-10' });
    // 11/11 03:59 KST는 아직 11/10
    await db.setNow('2026-11-10T18:59:00Z');
    await db.as(m, (q) => q.query('select public.join_challenge($1)', [cid]));
    await db.as(m, (q) => q.query('select public.leave_challenge($1)', [cid]));
    await db.setNow('2026-11-10T19:00:00Z');
    await expectPgError(
      db.as(m, (q) => q.query('select public.join_challenge($1)', [cid])),
      'challenge_ended',
    );
  });

  it('CHL-R17: 끝난 챌린지는 참여를 취소할 수 없다(challenge_ended), 종료일 04:00 전까지는 가능', async () => {
    // 지난 종료일로는 만들 수 없어서(CHL-R25) 종료 전 시각에 만든다
    await db.setNow('2026-11-05T03:00:00Z');
    const { owner, gid } = await setup();
    const m = await addMember(db, gid, owner);
    const cid = await create(owner, { group_id: gid, start_date: '2026-11-01', end_date: '2026-11-10' });
    const count = async () =>
      (
        await db.admin.query<{ n: number }>(
          'select count(*)::int as n from public.challenge_participants where challenge_id = $1 and user_id = $2',
          [cid, m],
        )
      ).rows[0]!.n;
    await db.setNow('2026-11-10T18:59:00Z'); // 11/11 03:59 KST = 아직 11/10
    await db.as(m, (q) => q.query('select public.join_challenge($1)', [cid]));
    await db.setNow('2026-11-10T19:00:00Z'); // 11/11 04:00 KST
    await expectPgError(
      db.as(m, (q) => q.query('select public.leave_challenge($1)', [cid])),
      'challenge_ended',
    );
    expect(await count()).toBe(1);
    await db.setNow('2026-11-10T18:59:00Z');
    await db.as(m, (q) => q.query('select public.leave_challenge($1)', [cid]));
    expect(await count()).toBe(0);
  });

  it('CHL-R6: 비멤버 join_challenge는 not_member', async () => {
    const { owner, gid } = await setup();
    const cid = await create(owner, { group_id: gid });
    await expectPgError(
      db.as(await onboarded(), (q) => q.query('select public.join_challenge($1)', [cid])),
      'not_member',
    );
  });
});

describe('조회 권한', () => {
  it('CHL-R10: 다른 그룹 사용자는 challenges·fields·participants·public view 0행', async () => {
    const { owner, gid } = await setup();
    const cid = await create(owner, {
      group_id: gid,
      fields: [{ key: 'memo', label: '메모', kind: 'text', required: false }],
    });
    const outsider = await onboarded();
    await makeGroup(db, outsider, '남의 집');
    for (const [table, col] of [
      ['challenges', 'id'],
      ['challenge_fields', 'challenge_id'],
      ['challenge_participants', 'challenge_id'],
      ['challenge_participants_public', 'challenge_id'],
    ] as const) {
      const r = await db.as(outsider, (q) => q.query(`select 1 from public.${table} where ${col} = $1`, [cid]));
      expect({ table, n: r.rows.length }).toEqual({ table, n: 0 });
    }
    // 같은 그룹 멤버는 보인다
    const m = await addMember(db, gid, owner);
    const seen = await db.as(m, (q) => q.query('select 1 from public.challenge_fields where challenge_id = $1', [cid]));
    expect(seen.rows).toHaveLength(1);
  });

  it('CHL-R10: 그룹을 나간 사람은 챌린지를 못 본다', async () => {
    const { owner, gid } = await setup();
    const m = await addMember(db, gid, owner);
    const cid = await create(owner, { group_id: gid });
    await db.as(m, (q) => q.query('select public.leave_group($1)', [gid]));
    const r = await db.as(m, (q) => q.query('select 1 from public.challenges where id = $1', [cid]));
    expect(r.rows).toHaveLength(0);
  });

  it('CHL-R13: 남의 custom_title은 challenge_participants에서 0행, public view에는 행이 있음', async () => {
    const { owner, gid } = await setup();
    const m = await addMember(db, gid, owner);
    const cid = await create(owner, { group_id: gid });
    await db.as(owner, (q) => q.query(`select public.set_custom_title($1, '나만의 헬스')`, [cid]));
    const other = await db.as(m, (q) =>
      q.query('select custom_title from public.challenge_participants where challenge_id = $1', [cid]),
    );
    expect(other.rows).toHaveLength(0);
    const pub = await db.as(m, (q) =>
      q.query<Record<string, unknown>>('select * from public.challenge_participants_public where challenge_id = $1', [
        cid,
      ]),
    );
    expect(pub.rows).toHaveLength(1);
    expect(Object.keys(pub.rows[0]!).sort()).toEqual(['challenge_id', 'joined_at', 'user_id']);
    const mine = await db.as(owner, (q) =>
      q.query('select custom_title from public.challenge_participants where challenge_id = $1', [cid]),
    );
    expect(mine.rows).toEqual([{ custom_title: '나만의 헬스' }]);
  });

  it('CHL-R13: set_custom_title null이면 지우고, 21자·공백만은 invalid_challenge, 비참여자는 not_participant', async () => {
    const { owner, gid } = await setup();
    const m = await addMember(db, gid, owner);
    const cid = await create(owner, { group_id: gid });
    await db.as(owner, (q) => q.query(`select public.set_custom_title($1, '  내 제목  ')`, [cid]));
    const t = async () =>
      (
        await db.admin.query<{ t: string | null }>(
          'select custom_title as t from public.challenge_participants where challenge_id = $1 and user_id = $2',
          [cid, owner],
        )
      ).rows[0]?.t;
    expect(await t()).toBe('내 제목');
    await expectPgError(
      db.as(owner, (q) => q.query('select public.set_custom_title($1, $2)', [cid, '가'.repeat(21)])),
      'invalid_challenge',
    );
    await expectPgError(
      db.as(owner, (q) => q.query(`select public.set_custom_title($1, '   ')`, [cid])),
      'invalid_challenge',
    );
    await db.as(owner, (q) => q.query('select public.set_custom_title($1, null)', [cid]));
    expect(await t()).toBeNull();
    await expectPgError(
      db.as(m, (q) => q.query(`select public.set_custom_title($1, '남의 것')`, [cid])),
      'not_participant',
    );
  });
});
