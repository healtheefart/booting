import type { SupabaseClient } from '@supabase/supabase-js';

import { RpcError } from './errors';
import { emptyDraft, toPayload } from './form-builder/draft';
import {
  canManageChallenge,
  createChallenge,
  deleteChallenge,
  fetchChallengeDetail,
  joinChallenge,
  leaveChallenge,
  setCustomTitle,
  updateChallenge,
} from './queries';

const CID = '22222222-2222-4222-8222-222222222222';
const GID = '11111111-1111-4111-8111-111111111111';
const ME = 'u-me';
const NOW = new Date('2026-11-25T03:00:00Z'); // day_key 2026-11-25

type Result = { data: unknown; error: { message: string } | null };

function chain(result: Result, calls: string[], table: string) {
  const proxy: Record<string, unknown> = {};
  const handler =
    (name: string) =>
    (...a: unknown[]) => {
      calls.push(`${table}.${name}(${a.map(String).join(',')})`);
      return proxy;
    };
  for (const n of ['select', 'eq', 'in', 'order', 'limit']) proxy[n] = handler(n);
  proxy.maybeSingle = async () => result;
  proxy.then = (res: (v: Result) => unknown) => Promise.resolve(result).then(res);
  return proxy;
}

function fakeClient(tables: Record<string, Result>, rpc: Record<string, Result> = {}) {
  const calls: string[] = [];
  const client = {
    from: (t: string) => chain(tables[t] as Result, calls, t),
    rpc: async (name: string, args: unknown) => {
      calls.push(`rpc.${name}(${JSON.stringify(args)})`);
      return rpc[name] ?? { data: null, error: null };
    },
  };
  return { client: client as unknown as SupabaseClient, calls };
}

const ok = (data: unknown): Result => ({ data, error: null });
const fail = (message: string): Result => ({ data: null, error: { message } });

const challengeRow = {
  id: CID,
  group_id: GID,
  type: 'proof',
  title: '헬스',
  icon: null,
  start_date: '2026-11-20',
  end_date: '2026-12-20',
  goal_value: 20,
  budget_amount: null,
  metric_field_id: null,
  record_limit: { mode: 'none' },
  ranking_enabled: false,
};

const tables = (over: Record<string, Result> = {}): Record<string, Result> => ({
  challenges: ok(challengeRow),
  challenge_fields: ok([]),
  challenge_participants: ok({ custom_title: '내 운동' }),
  records: ok([{ user_id: ME, id: 'r1', captured_at: '2026-11-25T01:00:00Z', day_key: '2026-11-25' }]),
  public_profiles: ok([{ id: ME, nickname: '나', avatar_url: null }]),
  group_members: ok([{ user_id: ME, left_at: null }]),
  ...over,
});

const progress = ok([{ user_id: ME, days: 1, streak: 1, rate: 0.05, spent: null, remaining: null, total: null }]);

describe('challenge queries', () => {
  describe('fetchChallengeDetail', () => {
    it('CHL-R6~R9, R13: 챌린지·진행률·내 제목·오늘 기록을 읽어 상세 모델로 만든다', async () => {
      const { client, calls } = fakeClient(tables(), { challenge_progress: progress });
      const d = await fetchChallengeDetail(client, CID, ME, NOW);
      expect(d).not.toBeNull();
      expect(d?.myTitle).toBe('내 운동');
      expect(d?.joined).toBe(true);
      expect(d?.participants[0]).toMatchObject({ userId: ME, nickname: '나', todayCount: 1, progress: '달성 5%' });
      expect(d?.today).toBe('2026-11-25');
      expect(calls).toContain(`rpc.challenge_progress({"p_challenge_id":"${CID}"})`);
      expect(calls).toContain('records.eq(day_key,2026-11-25)');
      expect(calls).toContain('public_profiles.in(id,u-me)');
    });

    it('CHL-R10: 챌린지가 없거나 볼 수 없으면 null', async () => {
      const { client } = fakeClient(tables({ challenges: ok(null) }), { challenge_progress: progress });
      await expect(fetchChallengeDetail(client, CID, ME, NOW)).resolves.toBeNull();
    });

    it('CHL-R6: 참여하지 않았으면 joined=false, 참여자가 없으면 프로필을 읽지 않는다', async () => {
      const { client, calls } = fakeClient(tables({ challenge_participants: ok(null) }), {
        challenge_progress: ok([]),
      });
      const d = await fetchChallengeDetail(client, CID, ME, NOW);
      expect(d?.joined).toBe(false);
      expect(d?.participants).toEqual([]);
      expect(calls.some((c) => c.startsWith('public_profiles'))).toBe(false);
      expect(calls.some((c) => c.startsWith('group_members'))).toBe(false);
    });

    it('GRP-R16: 참여자의 그룹 멤버 행(left_at)을 읽어 나간 사람에 (나감)을 붙인다', async () => {
      const { client, calls } = fakeClient(
        tables({ group_members: ok([{ user_id: ME, left_at: '2026-11-24T00:00:00Z' }]) }),
        { challenge_progress: progress },
      );
      const d = await fetchChallengeDetail(client, CID, ME, NOW);
      expect(d?.participants[0]?.nickname).toBe('나 (나감)');
      expect(calls).toContain(`group_members.eq(group_id,${GID})`);
      expect(calls).toContain('group_members.in(user_id,u-me)');
    });

    it('읽기 오류는 던진다', async () => {
      for (const t of ['challenges', 'challenge_fields', 'challenge_participants', 'records']) {
        const { client } = fakeClient(tables({ [t]: fail('boom') }), { challenge_progress: progress });
        await expect(fetchChallengeDetail(client, CID, ME, NOW)).rejects.toEqual({ message: 'boom' });
      }
      const p = fakeClient(tables(), { challenge_progress: fail('not_member') });
      await expect(fetchChallengeDetail(p.client, CID, ME, NOW)).rejects.toBeInstanceOf(RpcError);
      const pr = fakeClient(tables({ public_profiles: fail('boom') }), { challenge_progress: progress });
      await expect(fetchChallengeDetail(pr.client, CID, ME, NOW)).rejects.toEqual({ message: 'boom' });
      const gm = fakeClient(tables({ group_members: fail('boom') }), { challenge_progress: progress });
      await expect(fetchChallengeDetail(gm.client, CID, ME, NOW)).rejects.toEqual({ message: 'boom' });
    });
  });

  describe('RPC', () => {
    const draft = () => ({ ...emptyDraft(), type: 'proof' as const, title: ' 헬스 ', goal: '10', days: 7 });

    it('CHL-R1: 만들기는 검증한 값을 create_challenge로 보내고 id를 돌려준다', async () => {
      const { client, calls } = fakeClient({}, { create_challenge: ok(CID) });
      await expect(createChallenge(client, toPayload(draft(), GID, '2026-11-25'))).resolves.toBe(CID);
      const call = calls.find((c) => c.startsWith('rpc.create_challenge')) ?? '';
      expect(call).toContain('"title":"헬스"'); // 앞뒤 공백은 뺀다
      expect(call).toContain('"p":');
    });

    it('CHL-R1: 검증에 실패한 값은 보내지 않는다', async () => {
      const { client, calls } = fakeClient({}, { create_challenge: ok(CID) });
      await expect(createChallenge(client, toPayload({ ...draft(), title: '' }, GID, '2026-11-25'))).rejects.toThrow();
      expect(calls).toEqual([]);
    });

    it('CHL-R1: RPC 오류는 코드를 담은 RpcError로 던진다', async () => {
      const { client } = fakeClient({}, { create_challenge: fail('invalid_metric') });
      await expect(createChallenge(client, toPayload(draft(), GID, '2026-11-25'))).rejects.toMatchObject({
        code: 'invalid_metric',
      });
    });

    it('CHL-R6, R16: 참여하기와 참여 취소', async () => {
      const { client, calls } = fakeClient({}, {});
      await joinChallenge(client, CID);
      await leaveChallenge(client, CID);
      expect(calls).toEqual([
        `rpc.join_challenge({"p_challenge_id":"${CID}"})`,
        `rpc.leave_challenge({"p_challenge_id":"${CID}"})`,
      ]);
      const failing = fakeClient({}, { join_challenge: fail('challenge_ended'), leave_challenge: fail('x') });
      await expect(joinChallenge(failing.client, CID)).rejects.toMatchObject({ code: 'challenge_ended' });
      await expect(leaveChallenge(failing.client, CID)).rejects.toBeInstanceOf(RpcError);
    });

    it('CHL-R13: 내 제목 정하기(null이면 지움)', async () => {
      const { client, calls } = fakeClient({}, { set_custom_title: fail('not_participant') });
      await expect(setCustomTitle(client, CID, '내 운동')).rejects.toMatchObject({ code: 'not_participant' });
      expect(calls[0]).toBe(`rpc.set_custom_title({"p_challenge_id":"${CID}","p_title":"내 운동"})`);
      const bad = fakeClient({}, { set_custom_title: fail('invalid_challenge') });
      await expect(setCustomTitle(bad.client, CID, '')).rejects.toMatchObject({ code: 'invalid_custom_title' });
      const clear = fakeClient({}, {});
      await setCustomTitle(clear.client, CID, null);
      expect(clear.calls[0]).toBe(`rpc.set_custom_title({"p_challenge_id":"${CID}","p_title":null})`);
    });

    it('CHL-R11, R15: 수정은 patch를 update_challenge로 보내고 오류 코드를 던진다', async () => {
      const { client, calls } = fakeClient({}, {});
      await updateChallenge(client, CID, { title: '새 제목', ranking_enabled: true });
      expect(calls).toEqual([
        `rpc.update_challenge({"p_challenge_id":"${CID}","p_patch":{"title":"새 제목","ranking_enabled":true}})`,
      ]);
      const bad = fakeClient({}, { update_challenge: fail('not_allowed') });
      await expect(updateChallenge(bad.client, CID, {})).rejects.toMatchObject({ code: 'not_allowed' });
    });

    it('CHL-R12: 삭제는 delete_challenge로 보낸다', async () => {
      const { client, calls } = fakeClient({}, {});
      await deleteChallenge(client, CID);
      expect(calls).toEqual([`rpc.delete_challenge({"p_challenge_id":"${CID}"})`]);
      const bad = fakeClient({}, { delete_challenge: fail('not_allowed') });
      await expect(deleteChallenge(bad.client, CID)).rejects.toMatchObject({ code: 'not_allowed' });
    });

    it('CHL-R11: can_manage_challenge는 true일 때만 true', async () => {
      const yes = fakeClient({}, { can_manage_challenge: ok(true) });
      await expect(canManageChallenge(yes.client, CID)).resolves.toBe(true);
      expect(yes.calls).toEqual([`rpc.can_manage_challenge({"p_challenge_id":"${CID}"})`]);
      const no = fakeClient({}, { can_manage_challenge: ok(false) });
      await expect(canManageChallenge(no.client, CID)).resolves.toBe(false);
      const none = fakeClient({}, { can_manage_challenge: ok(null) });
      await expect(canManageChallenge(none.client, CID)).resolves.toBe(false);
    });
  });
});
