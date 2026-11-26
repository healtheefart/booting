import type { SupabaseClient } from '@supabase/supabase-js';
import { CareRpcError } from './errors';
import {
  acknowledgeReminder,
  cancelCare,
  fetchCareList,
  fetchCareReminder,
  fetchCareStopped,
  fetchReceiverReachable,
  resumeCareFrom,
  sendCare,
  stopCareFrom,
} from './queries';

const GID = '11111111-1111-4111-8111-111111111111';
const RID = '22222222-2222-4222-8222-222222222222';
const ME = '33333333-3333-4333-8333-333333333333';
const YOU = '44444444-4444-4444-8444-444444444444';

type Result = { data: unknown; error: { message: string } | null };

// select 체인 가짜: 어떤 메서드를 불러도 자기 자신을 돌려주고, await하면 결과를 준다.
function chain(result: Result, calls: string[]) {
  const proxy: Record<string, unknown> = {};
  const handler =
    (name: string) =>
    (...a: unknown[]) => {
      calls.push(`${name}(${a.map(String).join(',')})`);
      return proxy;
    };
  for (const n of ['select', 'eq', 'in', 'order', 'limit']) proxy[n] = handler(n);
  proxy.maybeSingle = async () => {
    calls.push('maybeSingle()');
    return result;
  };
  proxy.then = (res: (v: Result) => unknown) => Promise.resolve(result).then(res);
  return proxy;
}

function fakeClient(tables: Record<string, Result>, rpc: Record<string, Result> = {}) {
  const calls: string[] = [];
  const client = {
    from: (t: string) => {
      calls.push(`from(${t})`);
      return chain(tables[t] as Result, calls);
    },
    rpc: jest.fn(async (n: string, a: unknown) => {
      calls.push(`rpc(${n},${JSON.stringify(a)})`);
      return rpc[n] as Result;
    }),
  };
  return { client: client as unknown as SupabaseClient, calls };
}

const listRow = {
  reminder_id: RID,
  role: 'sent',
  sender_id: ME,
  receiver_id: YOU,
  sender_nickname: '나',
  receiver_nickname: '엄마',
  message: '약 드세요',
  emoji: null,
  repeat_interval_min: 10,
  max_repeats: 3,
  sent_count: 1,
  status: 'sending',
  created_at: '2026-11-27T01:00:00Z',
  acknowledged_at: null,
};

const reminderRow = {
  id: RID,
  group_id: GID,
  sender_id: YOU,
  receiver_id: ME,
  message: '물 드세요',
  emoji: '💧',
  repeat_interval_min: 5,
  max_repeats: 2,
  sent_count: 2,
  status: 'missed',
  created_at: '2026-11-27T01:00:00Z',
  acknowledged_at: null,
};

describe('fetchCareList', () => {
  it('CARE-R7: care_list를 그룹 id로 부르고 행을 파싱한다', async () => {
    const { client, calls } = fakeClient({}, { care_list: { data: [listRow], error: null } });
    await expect(fetchCareList(client, GID)).resolves.toEqual([listRow]);
    expect(calls).toEqual([`rpc(care_list,{"p_group_id":"${GID}"})`]);
  });

  it('CARE-R7: 모양이 다른 행은 받지 않는다', async () => {
    const bad = { ...listRow, status: 'pending' };
    const { client } = fakeClient({}, { care_list: { data: [bad], error: null } });
    await expect(fetchCareList(client, GID)).rejects.toBeDefined();
  });

  it('CARE-R7: 멤버가 아니면 CareRpcError를 던진다', async () => {
    const { client } = fakeClient({}, { care_list: { data: null, error: { message: 'care_not_member' } } });
    await expect(fetchCareList(client, GID)).rejects.toEqual(new CareRpcError('care_not_member'));
  });
});

describe('fetchCareReminder', () => {
  it('CARE-R7: 챙겨주기를 id로 읽고 두 사람 닉네임과 내 역할을 붙인다', async () => {
    const { client, calls } = fakeClient({
      care_reminders: { data: reminderRow, error: null },
      public_profiles: {
        data: [
          { id: YOU, nickname: '아들' },
          { id: ME, nickname: '엄마' },
        ],
        error: null,
      },
    });
    await expect(fetchCareReminder(client, RID, ME)).resolves.toEqual({
      reminder_id: RID,
      group_id: GID,
      role: 'received',
      sender_id: YOU,
      receiver_id: ME,
      sender_nickname: '아들',
      receiver_nickname: '엄마',
      message: '물 드세요',
      emoji: '💧',
      repeat_interval_min: 5,
      max_repeats: 2,
      sent_count: 2,
      status: 'missed',
      created_at: '2026-11-27T01:00:00Z',
      acknowledged_at: null,
    });
    expect(calls).toContain('from(care_reminders)');
    expect(calls).toContain(`eq(id,${RID})`);
    expect(calls).toContain('maybeSingle()');
    expect(calls).toContain('from(public_profiles)');
    expect(calls).toContain(`in(id,${YOU},${ME})`);
  });

  it('CARE-R7: 보낸 사람이면 역할은 sent, 닉네임을 볼 수 없으면 알 수 없음', async () => {
    const { client } = fakeClient({
      care_reminders: { data: { ...reminderRow, sender_id: ME, receiver_id: YOU }, error: null },
      public_profiles: { data: [{ id: ME, nickname: '나' }], error: null },
    });
    const row = await fetchCareReminder(client, RID, ME);
    expect(row?.role).toBe('sent');
    expect(row?.sender_nickname).toBe('나');
    expect(row?.receiver_nickname).toBe('알 수 없음');
  });

  it('CARE-R7: 볼 수 없는(보호자·받는 사람이 아닌) 챙겨주기는 null', async () => {
    const { client, calls } = fakeClient({ care_reminders: { data: null, error: null } });
    await expect(fetchCareReminder(client, RID, ME)).resolves.toBeNull();
    expect(calls).not.toContain('from(public_profiles)');
  });

  it('CARE-R7: 읽기 오류는 던진다', async () => {
    const { client } = fakeClient({ care_reminders: { data: null, error: { message: 'boom' } } });
    await expect(fetchCareReminder(client, RID, ME)).rejects.toBeDefined();
    const p = fakeClient({
      care_reminders: { data: reminderRow, error: null },
      public_profiles: { data: null, error: { message: 'boom' } },
    });
    await expect(fetchCareReminder(p.client, RID, ME)).rejects.toBeDefined();
  });

  it('CARE-R7: 앱은 push_tokens와 profiles를 읽지 않는다', async () => {
    const { client, calls } = fakeClient({
      care_reminders: { data: reminderRow, error: null },
      public_profiles: { data: [], error: null },
    });
    await fetchCareReminder(client, RID, ME);
    expect(calls).not.toContain('from(push_tokens)');
    expect(calls).not.toContain('from(profiles)');
  });
});

describe('fetchCareStopped', () => {
  it('CARE-R9/R17: 그 그룹·그 보호자의 그만 받기 행이 있으면 true', async () => {
    const { client, calls } = fakeClient({ care_stops: { data: [{ sender_id: YOU }], error: null } });
    await expect(fetchCareStopped(client, GID, YOU)).resolves.toBe(true);
    expect(calls).toContain('from(care_stops)');
    expect(calls).toContain(`eq(group_id,${GID})`);
    expect(calls).toContain(`eq(sender_id,${YOU})`);
  });

  it('CARE-R9/R17: 행이 없으면 false, 오류는 던진다', async () => {
    const none = fakeClient({ care_stops: { data: [], error: null } });
    await expect(fetchCareStopped(none.client, GID, YOU)).resolves.toBe(false);
    const bad = fakeClient({ care_stops: { data: null, error: { message: 'boom' } } });
    await expect(fetchCareStopped(bad.client, GID, YOU)).rejects.toBeDefined();
  });
});

describe('fetchReceiverReachable', () => {
  it('CARE-R13: care_receiver_reachable 결과를 그대로 돌려준다', async () => {
    const yes = fakeClient({}, { care_receiver_reachable: { data: true, error: null } });
    await expect(fetchReceiverReachable(yes.client, GID, YOU)).resolves.toBe(true);
    expect(yes.calls).toEqual([`rpc(care_receiver_reachable,{"p_group_id":"${GID}","p_receiver_id":"${YOU}"})`]);
    const no = fakeClient({}, { care_receiver_reachable: { data: false, error: null } });
    await expect(fetchReceiverReachable(no.client, GID, YOU)).resolves.toBe(false);
  });

  it('CARE-R13: 오류는 CareRpcError로 던진다', async () => {
    const { client } = fakeClient(
      {},
      { care_receiver_reachable: { data: null, error: { message: 'care_not_member' } } },
    );
    await expect(fetchReceiverReachable(client, GID, YOU)).rejects.toEqual(new CareRpcError('care_not_member'));
  });
});

describe('sendCare', () => {
  const input = { receiverId: YOU, message: '약 드세요', emoji: '💊', repeatIntervalMin: 10, maxRepeats: 3 };

  it('CARE-R1: send_care에 폼 값을 넘기고 챙겨주기 id와 받지 못할 수 있음을 돌려준다', async () => {
    const { client, calls } = fakeClient(
      {},
      { send_care: { data: [{ reminder_id: RID, may_not_receive: true }], error: null } },
    );
    await expect(sendCare(client, GID, input)).resolves.toEqual({ reminderId: RID, mayNotReceive: true });
    expect(calls).toEqual([
      `rpc(send_care,${JSON.stringify({
        p_group_id: GID,
        p_receiver_id: YOU,
        p_message: '약 드세요',
        p_emoji: '💊',
        p_repeat_interval_min: 10,
        p_max_repeats: 3,
      })})`,
    ]);
  });

  it('CARE-R15: 이모지를 고르지 않으면 null로 보낸다', async () => {
    const { client, calls } = fakeClient(
      {},
      { send_care: { data: [{ reminder_id: RID, may_not_receive: false }], error: null } },
    );
    await expect(sendCare(client, GID, { ...input, emoji: null })).resolves.toEqual({
      reminderId: RID,
      mayNotReceive: false,
    });
    expect(calls[0]).toContain('"p_emoji":null');
  });

  it('CARE-R9: 그만 받기 뒤 보내면 CareRpcError(care_stopped)', async () => {
    const { client } = fakeClient({}, { send_care: { data: null, error: { message: 'care_stopped' } } });
    await expect(sendCare(client, GID, input)).rejects.toEqual(new CareRpcError('care_stopped'));
  });

  it('CARE-R1: 결과 모양이 다르면 던진다', async () => {
    const { client } = fakeClient({}, { send_care: { data: [], error: null } });
    await expect(sendCare(client, GID, input)).rejects.toBeDefined();
  });
});

describe('확인·그만 받기·다시 받기·취소 RPC', () => {
  it('CARE-R4: acknowledge_reminder를 챙겨주기 id로 부른다', async () => {
    const { client, calls } = fakeClient({}, { acknowledge_reminder: { data: null, error: null } });
    await acknowledgeReminder(client, RID);
    expect(calls).toEqual([`rpc(acknowledge_reminder,{"p_reminder_id":"${RID}"})`]);
  });

  it('CARE-R4: 확인 오류는 CareRpcError로 던진다', async () => {
    const { client } = fakeClient({}, { acknowledge_reminder: { data: null, error: { message: 'care_closed' } } });
    await expect(acknowledgeReminder(client, RID)).rejects.toEqual(new CareRpcError('care_closed'));
  });

  it('CARE-R9: stop_care_from을 그룹·보호자로 부른다', async () => {
    const { client, calls } = fakeClient({}, { stop_care_from: { data: null, error: null } });
    await stopCareFrom(client, GID, YOU);
    expect(calls).toEqual([`rpc(stop_care_from,{"p_group_id":"${GID}","p_sender_id":"${YOU}"})`]);
  });

  it('CARE-R17: resume_care_from을 그룹·보호자로 부른다', async () => {
    const { client, calls } = fakeClient({}, { resume_care_from: { data: null, error: null } });
    await resumeCareFrom(client, GID, YOU);
    expect(calls).toEqual([`rpc(resume_care_from,{"p_group_id":"${GID}","p_sender_id":"${YOU}"})`]);
  });

  it('CARE-R18: cancel_care를 챙겨주기 id로 부르고 오류는 던진다', async () => {
    const { client, calls } = fakeClient({}, { cancel_care: { data: null, error: null } });
    await cancelCare(client, RID);
    expect(calls).toEqual([`rpc(cancel_care,{"p_reminder_id":"${RID}"})`]);
    const bad = fakeClient({}, { cancel_care: { data: null, error: { message: 'care_not_sender' } } });
    await expect(cancelCare(bad.client, RID)).rejects.toEqual(new CareRpcError('care_not_sender'));
  });
});
