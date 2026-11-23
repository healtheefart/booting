import { randomUUID } from 'node:crypto';

import { createTestDb, expectPgError, pgErrorCode, type TestDb } from './helpers/db';
import { addMember, kst, makeChallenge, makeGroup, recordAt, type ChallengeInput } from './helpers/fixtures';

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

const NOW = kst('2026-11-23 12:00');

/** 그룹 + 챌린지(기본: 인증형 11/01~12/31, 제한 없음). 시각은 11/23 12:00 KST로 고정 */
async function setup(p: Partial<ChallengeInput> = {}, ownerName = '기록이') {
  await db.setNow(NOW);
  const owner = await db.createUser({ nickname: ownerName, onboarded: true });
  const gid = await makeGroup(db, owner);
  const cid = await makeChallenge(db, owner, { group_id: gid, ...p });
  return { owner, gid, cid };
}

const insert = (uid: string, cid: string, capturedAt: string, values: Record<string, unknown> = {}, id?: string) =>
  db.insertRecord(uid, cid, { capturedAt, values, id });

const count = async (sql: string, params: unknown[]) =>
  (await db.admin.query<{ n: number }>(`select count(*)::int as n from ${sql}`, params)).rows[0]?.n;

const budgetChallenge: Partial<ChallengeInput> = {
  type: 'budget',
  goal_value: null,
  budget_amount: 50000,
  fields: [
    { key: 'amount', label: '금액', kind: 'number', unit: '원', required: true },
    { key: 'menu', label: '메뉴', kind: 'select', options: ['커피', '차'], required: true },
    { key: 'memo', label: '메모', kind: 'text', required: false },
    { key: 'ice', label: '아이스', kind: 'boolean', required: false },
  ],
  metric_field_key: 'amount',
};

describe('day_key', () => {
  it('REC-R8: 03:59 KST captured_at → 전날 day_key, 04:00은 당일', async () => {
    const { owner, cid } = await setup();
    await db.setNow(kst('2026-11-23 04:30'));
    const a = await insert(owner, cid, kst('2026-11-23 03:59'));
    const b = await insert(owner, cid, kst('2026-11-23 04:00'));
    const r = await db.admin.query<{ id: string; d: string }>(
      'select id::text as id, day_key::text as d from public.records where id = any($1::uuid[])',
      [[a, b]],
    );
    expect(Object.fromEntries(r.rows.map((x) => [x.id, x.d]))).toEqual({ [a]: '2026-11-22', [b]: '2026-11-23' });
  });

  it('REC-R8: 앱이 보낸 day_key는 무시하고 서버가 계산한다', async () => {
    const { owner, gid, cid } = await setup();
    const id = randomUUID();
    await db.as(owner, (q) =>
      q.query(
        `insert into public.records (id, challenge_id, duration_ms, captured_at, "values", day_key, video_path, thumb_path)
         values ($1, $2, 3000, $3, '{}', '2020-01-01', $4, $5)`,
        [id, cid, kst('2026-11-23 11:00'), `${gid}/${cid}/${id}.mp4`, `${gid}/${cid}/${id}.jpg`],
      ),
    );
    const r = await db.admin.query<{ d: string }>('select day_key::text as d from public.records where id = $1', [id]);
    expect(r.rows[0]?.d).toBe('2026-11-23');
  });
});

describe('중복 저장 방지', () => {
  it('REC-R6: 같은 id 두 번 INSERT(on conflict do nothing) 시 기록 1건·메시지 1건', async () => {
    const { owner, gid, cid } = await setup({ record_limit: { mode: 'per_day', value: 1 } });
    const id = randomUUID();
    await insert(owner, cid, kst('2026-11-23 11:00'), {}, id);
    await insert(owner, cid, kst('2026-11-23 11:00'), {}, id);
    expect(await count('public.records where id = $1', [id])).toBe(1);
    expect(await count(`public.messages where group_id = $1 and ref_id = $2`, [gid, id])).toBe(1);
  });

  it('REC-R6: 이미 저장된 기록은 24시간이 지나 다시 보내도 오류 없이 무시된다', async () => {
    const { owner, cid } = await setup();
    const id = randomUUID();
    await insert(owner, cid, kst('2026-11-23 11:00'), {}, id);
    await db.setNow(kst('2026-11-25 11:00'));
    await insert(owner, cid, kst('2026-11-23 11:00'), {}, id);
    expect(await count('public.records where id = $1', [id])).toBe(1);
  });
});

describe('입력값 검증', () => {
  it('REC-R7: 필수 누락·숫자 아님·선택지 밖·정의에 없는 key·형식 오류 거부(invalid_values)', async () => {
    const { owner, cid } = await setup(budgetChallenge);
    const at = kst('2026-11-23 11:00');
    for (const values of [
      { menu: '커피' }, // amount 누락
      { amount: null, menu: '커피' },
      { amount: '4500', menu: '커피' }, // 문자열 숫자
      { amount: 4500, menu: '주스' }, // 선택지 밖
      { amount: 4500, menu: '커피', extra: 1 }, // 정의에 없는 key
      { amount: 4500, menu: '커피', ice: 'yes' }, // boolean 아님
      { amount: 4500, menu: '커피', memo: 3 }, // text 아님
    ]) {
      await expectPgError(insert(owner, cid, at, values), 'invalid_values');
    }
    await expectPgError(
      db.as(owner, (q) =>
        q.query(
          `insert into public.records (id, challenge_id, duration_ms, captured_at, "values") values ($1, $2, 3000, $3, '[]')`,
          [randomUUID(), cid, at],
        ),
      ),
      'invalid_values',
    );
  });

  it('REC-R7: 선택 항목은 빠지거나 null이어도 된다', async () => {
    const { owner, cid } = await setup(budgetChallenge);
    await insert(owner, cid, kst('2026-11-23 11:00'), { amount: 4500, menu: '커피' });
    await insert(owner, cid, kst('2026-11-23 11:01'), { amount: 0, menu: '차', memo: null, ice: false });
  });

  it('CHL-R18: 예산 metric -1 거부, 텍스트 101자 거부, 100자 허용', async () => {
    const { owner, cid } = await setup(budgetChallenge);
    const at = kst('2026-11-23 11:00');
    await expectPgError(insert(owner, cid, at, { amount: -1, menu: '커피' }), 'invalid_values');
    await expectPgError(insert(owner, cid, at, { amount: 1, menu: '커피', memo: '가'.repeat(101) }), 'invalid_values');
    await insert(owner, cid, at, { amount: 1, menu: '커피', memo: '가'.repeat(100) });
  });

  it('REC-R3: duration_ms는 2000~5500만', async () => {
    const { owner, cid } = await setup();
    const at = kst('2026-11-23 11:00');
    expect(await pgErrorCode(db.insertRecord(owner, cid, { capturedAt: at, durationMs: 1999 }))).toBe('23514');
    expect(await pgErrorCode(db.insertRecord(owner, cid, { capturedAt: at, durationMs: 5501 }))).toBe('23514');
    await db.insertRecord(owner, cid, { capturedAt: at, durationMs: 5500 });
  });
});

describe('영상 경로', () => {
  it('REC-R7: video_path·thumb_path가 없거나 규칙과 다르면 invalid_media_path', async () => {
    const { owner, gid, cid } = await setup();
    const other = await makeChallenge(db, owner, { group_id: gid, title: '다른 챌린지' });
    const at = kst('2026-11-23 11:00');
    const id = randomUUID();
    const p = `${gid}/${cid}/${id}`;
    const someoneElse = `${gid}/${cid}/${randomUUID()}`;
    for (const [videoPath, thumbPath] of [
      [null, `${p}.jpg`],
      [`${p}.mp4`, null],
      [null, null],
      [`${someoneElse}.mp4`, `${p}.jpg`], // 남의 클립
      [`${p}.mp4`, `${someoneElse}.jpg`],
      [`${gid}/${other}/${id}.mp4`, `${gid}/${other}/${id}.jpg`], // 다른 챌린지 폴더
      [`${randomUUID()}/${cid}/${id}.mp4`, `${randomUUID()}/${cid}/${id}.jpg`], // 다른 그룹 폴더
      [`${p}.jpg`, `${p}.mp4`], // 확장자 뒤바뀜
      [`${p}.mov`, `${p}.jpg`],
    ] as const) {
      await expectPgError(
        db.insertRecord(owner, cid, { capturedAt: at, id, videoPath, thumbPath }),
        'invalid_media_path',
      );
    }
    expect(await count('public.records where id = $1', [id])).toBe(0);
    await db.insertRecord(owner, cid, { capturedAt: at, id });
    expect(await count('public.records where id = $1', [id])).toBe(1);
  });

  it('REC-R6: 같은 id 재시도 건너뛰기는 advisory lock 뒤에 한 번 더 확인한다(함수 정의 검사)', async () => {
    // PGlite는 연결이 하나라 두 트랜잭션의 진짜 동시 INSERT를 재현할 수 없다.
    // 그래서 동작 대신 records_before_insert 정의에서 "lock → 같은 id 재검사" 순서를 확인한다.
    const r = await db.admin.query<{ src: string }>(
      `select prosrc as src from pg_proc where proname = 'records_before_insert' and pronamespace = 'public'::regnamespace`,
    );
    const src = r.rows[0]!.src;
    const lockAt = src.indexOf('pg_advisory_xact_lock');
    expect(lockAt).toBeGreaterThan(-1);
    const recheck = /exists\s*\(\s*select 1 from public\.records r where r\.id = new\.id\s*\)/g;
    const positions = [...src.matchAll(recheck)].map((m) => m.index ?? -1);
    expect(positions.some((i) => i > lockAt)).toBe(true);
  });
});

describe('참여·기간', () => {
  it('REC-R7: 비참여자 not_participant', async () => {
    const { owner, gid, cid } = await setup();
    const m = await addMember(db, gid, owner);
    await expectPgError(insert(m, cid, kst('2026-11-23 11:00')), 'not_participant');
  });

  it('REC-R7: 그룹을 나간 참여자의 기록 거부', async () => {
    const { owner, gid, cid } = await setup();
    const m = await addMember(db, gid, owner);
    await db.as(m, (q) => q.query('select public.join_challenge($1)', [cid]));
    await insert(m, cid, kst('2026-11-23 11:00'));
    await db.as(m, (q) => q.query('select public.leave_group($1)', [gid]));
    await expectPgError(insert(m, cid, kst('2026-11-23 11:30')), 'not_participant');
  });

  it('REC-R7: 남의 이름(user_id)으로는 기록할 수 없다', async () => {
    const { owner, gid, cid } = await setup();
    const m = await addMember(db, gid, owner);
    const id = randomUUID();
    // 경로는 규칙대로 채워 트리거를 통과시키고 RLS(user_id = auth.uid())만 걸리게 한다
    const code = await pgErrorCode(
      db.as(m, (q) =>
        q.query(
          `insert into public.records (id, challenge_id, user_id, duration_ms, captured_at, "values", video_path, thumb_path)
           values ($1, $2, $3, 3000, $4, '{}', $5, $6)`,
          [id, cid, owner, kst('2026-11-23 11:00'), `${gid}/${cid}/${id}.mp4`, `${gid}/${cid}/${id}.jpg`],
        ),
      ),
    );
    expect(code).toBe('42501');
  });

  it('REC-R7/CHL-R17: 시작 전·종료 후 challenge_not_active', async () => {
    const { owner, gid } = await setup();
    const future = await makeChallenge(db, owner, { group_id: gid, start_date: '2026-11-24', end_date: '2026-11-30' });
    await expectPgError(insert(owner, future, kst('2026-11-23 11:00')), 'challenge_not_active');
    // 11/24 04:00 KST부터 기록 가능
    await db.setNow(kst('2026-11-24 04:01'));
    await expectPgError(insert(owner, future, kst('2026-11-24 03:59')), 'challenge_not_active');
    await insert(owner, future, kst('2026-11-24 04:00'));

    await db.setNow(NOW);
    const ended = await makeChallenge(db, owner, { group_id: gid, start_date: '2026-11-01', end_date: '2026-11-22' });
    await expectPgError(insert(owner, ended, kst('2026-11-23 11:00')), 'challenge_not_active');
  });

  it('CHL-R17: 종료일에 찍었어도 종료 다음 day_key에 도착하면 거부', async () => {
    await db.setNow(kst('2026-11-22 23:00'));
    const owner = await db.createUser({ onboarded: true });
    const gid = await makeGroup(db, owner);
    const cid = await makeChallenge(db, owner, { group_id: gid, start_date: '2026-11-01', end_date: '2026-11-22' });
    await db.setNow(kst('2026-11-23 04:10'));
    await expectPgError(insert(owner, cid, kst('2026-11-22 23:00')), 'challenge_not_active');
  });
});

describe('기록 제한', () => {
  it('REC-R7: per_day 1에서 같은 day_key 두 번째 record_limit_reached, 다음 날은 허용', async () => {
    const { owner, cid } = await setup({ record_limit: { mode: 'per_day', value: 1 } });
    await insert(owner, cid, kst('2026-11-23 05:00'));
    await expectPgError(insert(owner, cid, kst('2026-11-23 11:00')), 'record_limit_reached');
    await recordAt(db, owner, cid, kst('2026-11-24 04:00'));
  });

  it('REC-R7: per_day 제한은 사람마다 따로 센다', async () => {
    const { owner, gid, cid } = await setup({ record_limit: { mode: 'per_day', value: 1 } });
    const m = await addMember(db, gid, owner);
    await db.as(m, (q) => q.query('select public.join_challenge($1)', [cid]));
    await insert(owner, cid, kst('2026-11-23 05:00'));
    await insert(m, cid, kst('2026-11-23 05:00'));
  });

  it('REC-R7: interval 3에서 2시간 뒤 거부·3시간 뒤 허용', async () => {
    const { owner, cid } = await setup({ record_limit: { mode: 'interval', value: 3 } });
    await insert(owner, cid, kst('2026-11-23 05:00'));
    await expectPgError(insert(owner, cid, kst('2026-11-23 07:00')), 'record_limit_reached');
    await insert(owner, cid, kst('2026-11-23 08:00'));
  });

  it('REC-R13: interval은 늦게 도착한 앞선 촬영도 간격으로 막는다', async () => {
    const { owner, cid } = await setup({ record_limit: { mode: 'interval', value: 3 } });
    await insert(owner, cid, kst('2026-11-23 10:00'));
    await expectPgError(insert(owner, cid, kst('2026-11-23 08:30')), 'record_limit_reached');
  });

  it('CHL-R5: 제한 none에서도 31번째 daily_cap_reached', async () => {
    const { owner, cid } = await setup();
    for (let i = 0; i < 30; i += 1) {
      await insert(owner, cid, new Date(Date.parse(kst('2026-11-23 05:00')) + i * 60_000).toISOString());
    }
    await expectPgError(insert(owner, cid, kst('2026-11-23 11:00')), 'daily_cap_reached');
  });

  it('REC-R7: 기록 트리거는 사용자·챌린지 단위 advisory lock을 건다', async () => {
    const def = await db.admin.query<{ d: string }>(
      `select pg_get_functiondef(p.oid) as d from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname = 'records_before_insert'`,
    );
    expect(def.rows[0]?.d).toMatch(/pg_advisory_xact_lock\s*\(\s*hashtext/i);
  });
});

describe('촬영 시각 인정 범위', () => {
  it('REC-R13: 24시간 1분 전 captured_at record_too_old, 6분 미래 record_in_future, 4분 미래 허용', async () => {
    const { owner, cid } = await setup();
    await expectPgError(insert(owner, cid, kst('2026-11-22 11:59')), 'record_too_old');
    await expectPgError(insert(owner, cid, kst('2026-11-23 12:06')), 'record_in_future');
    await insert(owner, cid, kst('2026-11-23 12:04'));
    await insert(owner, cid, kst('2026-11-22 12:01'));
  });

  it('REC-R13: 03:50 촬영 04:10 도착은 전날 제한으로 판정', async () => {
    const { owner, cid } = await setup({ record_limit: { mode: 'per_day', value: 1 } });
    await recordAt(db, owner, cid, kst('2026-11-22 20:00')); // 11/22 기록 1개
    await db.setNow(kst('2026-11-23 04:10'));
    await expectPgError(insert(owner, cid, kst('2026-11-23 03:50')), 'record_limit_reached');
    await insert(owner, cid, kst('2026-11-23 04:05')); // 11/23은 아직 0개
  });
});

describe('기록 후 처리', () => {
  it("REC-R9: system 메시지 ref_id = 기록 id, '{닉네임}님이 '{title}' 기록을 남겼어요'(activity)", async () => {
    const { owner, gid, cid } = await setup({ title: '물 2L' }, '물마시기');
    const id = await insert(owner, cid, kst('2026-11-23 11:00'));
    const m = await db.admin.query(
      `select body, ref_type, ref_id::text as ref_id, system_kind, sender_id from public.messages where group_id = $1 and ref_type = 'record'`,
      [gid],
    );
    expect(m.rows).toEqual([
      {
        body: "물마시기님이 '물 2L' 기록을 남겼어요",
        ref_type: 'record',
        ref_id: id,
        system_kind: 'activity',
        sender_id: null,
      },
    ]);
  });

  it('REC-R9: 활동 소식은 내 제목이 아니라 기본 제목을 쓴다', async () => {
    const { owner, gid, cid } = await setup({ title: '기본 제목' }, '제목쟁이');
    await db.as(owner, (q) => q.query(`select public.set_custom_title($1, '비밀 제목')`, [cid]));
    await insert(owner, cid, kst('2026-11-23 11:00'));
    const m = await db.admin.query<{ body: string }>(
      `select body from public.messages where group_id = $1 and ref_type = 'record'`,
      [gid],
    );
    expect(m.rows[0]?.body).toBe("제목쟁이님이 '기본 제목' 기록을 남겼어요");
  });

  it('REC-R10: activity_status = {challenge_id, captured_at}', async () => {
    const { owner, cid } = await setup();
    const at = kst('2026-11-23 11:00');
    await insert(owner, cid, at);
    const r = await db.admin.query<{ c: string; t: string }>(
      `select activity_status->>'challenge_id' as c,
              (activity_status->>'captured_at')::timestamptz = $2::timestamptz as t
         from public.profiles where id = $1`,
      [owner, at],
    );
    expect(r.rows[0]).toEqual({ c: cid, t: true });
  });
});

describe('조회 권한', () => {
  it('REC-R11: 다른 그룹 사용자 records 0행, 같은 그룹 멤버는 보인다', async () => {
    const { owner, gid, cid } = await setup();
    const id = await insert(owner, cid, kst('2026-11-23 11:00'));
    const outsider = await db.createUser({ onboarded: true });
    await makeGroup(db, outsider, '남의 집');
    const r = await db.as(outsider, (q) => q.query('select 1 from public.records where id = $1', [id]));
    expect(r.rows).toHaveLength(0);
    const m = await addMember(db, gid, owner);
    const seen = await db.as(m, (q) => q.query('select 1 from public.records where id = $1', [id]));
    expect(seen.rows).toHaveLength(1);
  });

  it('REC-R11: 다른 그룹 사용자는 그 그룹 경로의 storage.objects를 읽지도 쓰지도 못한다', async () => {
    const { owner, gid, cid } = await setup();
    const path = `${gid}/${cid}/${randomUUID()}.mp4`;
    await db.as(owner, (q) =>
      q.query(`insert into storage.objects (bucket_id, name, owner) values ('records', $1, $2)`, [path, owner]),
    );
    const outsider = await db.createUser({ onboarded: true });
    await makeGroup(db, outsider, '남의 집');
    const r = await db.as(outsider, (q) =>
      q.query(`select 1 from storage.objects where bucket_id = 'records' and name = $1`, [path]),
    );
    expect(r.rows).toHaveLength(0);
    const w = await pgErrorCode(
      db.as(outsider, (q) =>
        q.query(`insert into storage.objects (bucket_id, name, owner) values ('records', $1, $2)`, [
          `${gid}/${cid}/x.mp4`,
          outsider,
        ]),
      ),
    );
    expect(w).toBe('42501');
    const bad = await pgErrorCode(
      db.as(outsider, (q) =>
        q.query(`insert into storage.objects (bucket_id, name, owner) values ('records', 'not-a-uuid/x.mp4', $1)`, [
          outsider,
        ]),
      ),
    );
    expect(bad).toBe('42501');
    const m = await addMember(db, gid, owner);
    const seen = await db.as(m, (q) =>
      q.query(`select 1 from storage.objects where bucket_id = 'records' and name = $1`, [path]),
    );
    expect(seen.rows).toHaveLength(1);
  });

  it('REC-R6: 같은 경로에 다시 올리면(업서트) 본인 파일은 덮어쓸 수 있고 남의 파일은 못 바꾼다', async () => {
    const { owner, gid, cid } = await setup();
    const m = await addMember(db, gid, owner);
    const path = `${gid}/${cid}/${randomUUID()}.mp4`;
    await db.as(owner, (q) =>
      q.query(`insert into storage.objects (bucket_id, name, owner) values ('records', $1, $2)`, [path, owner]),
    );
    const mine = await db.as(owner, (q) =>
      q.query(`update storage.objects set created_at = now() where bucket_id = 'records' and name = $1`, [path]),
    );
    expect(mine.affectedRows).toBe(1);
    const theirs = await db.as(m, (q) =>
      q.query(`update storage.objects set owner = $2 where bucket_id = 'records' and name = $1`, [path, m]),
    );
    expect(theirs.affectedRows).toBe(0);
  });

  it('REC-R11: 남의 이름(owner)으로 파일을 올릴 수 없다', async () => {
    const { owner, gid, cid } = await setup();
    const m = await addMember(db, gid, owner);
    const code = await pgErrorCode(
      db.as(m, (q) =>
        q.query(`insert into storage.objects (bucket_id, name, owner) values ('records', $1, $2)`, [
          `${gid}/${cid}/${randomUUID()}.mp4`,
          owner,
        ]),
      ),
    );
    expect(code).toBe('42501');
  });

  it('REC-R6: INSERT 전에는 재업로드 덮어쓰기 허용', async () => {
    const { owner, gid, cid } = await setup();
    const id = randomUUID();
    for (const ext of ['mp4', 'jpg']) {
      const path = `${gid}/${cid}/${id}.${ext}`;
      await db.as(owner, (q) =>
        q.query(`insert into storage.objects (bucket_id, name, owner) values ('records', $1, $2)`, [path, owner]),
      );
      const u = await db.as(owner, (q) =>
        q.query(`update storage.objects set created_at = now() where bucket_id = 'records' and name = $1`, [path]),
      );
      expect(u.affectedRows).toBe(1);
    }
  });

  it('REC-R12: records INSERT 뒤에는 같은 경로 storage update 0행', async () => {
    const { owner, gid, cid } = await setup();
    const id = randomUUID();
    for (const ext of ['mp4', 'jpg']) {
      await db.as(owner, (q) =>
        q.query(`insert into storage.objects (bucket_id, name, owner) values ('records', $1, $2)`, [
          `${gid}/${cid}/${id}.${ext}`,
          owner,
        ]),
      );
    }
    await insert(owner, cid, kst('2026-11-23 11:00'), {}, id);
    for (const ext of ['mp4', 'jpg']) {
      const u = await db.as(owner, (q) =>
        q.query(`update storage.objects set created_at = now() where bucket_id = 'records' and name = $1`, [
          `${gid}/${cid}/${id}.${ext}`,
        ]),
      );
      expect(u.affectedRows).toBe(0);
    }
  });

  it('REC-R11: records 업로드 경로는 {그룹}/{그 그룹의 챌린지}/{uuid}.mp4|.jpg만', async () => {
    const { owner, gid, cid } = await setup();
    const other = await setup({}, '남의집');
    const up = (name: string) =>
      pgErrorCode(
        db.as(owner, (q) =>
          q.query(`insert into storage.objects (bucket_id, name, owner) values ('records', $1, $2)`, [name, owner]),
        ),
      );
    const id = randomUUID();
    expect(await up(`${gid}/${other.cid}/${id}.mp4`)).toBe('42501'); // 다른 그룹의 챌린지
    expect(await up(`${gid}/${randomUUID()}/${id}.mp4`)).toBe('42501'); // 없는 챌린지
    expect(await up(`${gid}/not-a-uuid/${id}.mp4`)).toBe('42501');
    expect(await up(`${gid}/${cid}/x.mp4`)).toBe('42501'); // 파일 이름이 uuid가 아님
    expect(await up(`${gid}/${cid}/${id}.png`)).toBe('42501');
    expect(await up(`${gid}/${cid}/${id}.mp4.jpg`)).toBe('42501');
    expect(await up(`${gid}/${cid}/sub/${id}.mp4`)).toBe('42501');
    expect(await up(`${gid}/${cid}/${id}.mp4`)).toBeUndefined();
    expect(await up(`${gid}/${cid}/${id}.jpg`)).toBeUndefined();
  });

  it('REC-R11: records 버킷은 6MB, video/mp4·image/jpeg만', async () => {
    const r = await db.admin.query<{ file_size_limit: number; allowed_mime_types: string[] }>(
      `select file_size_limit::int as file_size_limit, allowed_mime_types from storage.buckets where id = 'records'`,
    );
    expect(r.rows).toEqual([{ file_size_limit: 6 * 1024 * 1024, allowed_mime_types: ['video/mp4', 'image/jpeg'] }]);
  });

  it('REC-R11: records 버킷은 비공개', async () => {
    const r = await db.admin.query(`select public from storage.buckets where id = 'records'`);
    expect(r.rows).toEqual([{ public: false }]);
  });

  it('REC-R12: update 0행, delete 0행', async () => {
    const { owner, cid } = await setup(budgetChallenge);
    const id = await insert(owner, cid, kst('2026-11-23 11:00'), { amount: 100, menu: '차' });
    const u = await db.as(owner, (q) =>
      q.query(`update public.records set "values" = '{"amount":1,"menu":"차"}' where id = $1`, [id]),
    );
    expect(u.affectedRows).toBe(0);
    const d = await db.as(owner, (q) => q.query('delete from public.records where id = $1', [id]));
    expect(d.affectedRows).toBe(0);
    expect(await count('public.records where id = $1', [id])).toBe(1);
  });
});
