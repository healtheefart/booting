import { buildOperatorNotice, handleNotifyOperator, type NotifyOperatorDeps } from './operator-notice.ts';

const REPORT_ID = '11111111-1111-4111-8111-111111111111';
const OPERATOR = '22222222-2222-4222-8222-222222222222';
const SECRET = 'notify-secret';

function deps(over: Partial<NotifyOperatorDeps> = {}) {
  const enqueue = jest.fn<Promise<boolean>, [{ reportId: string; userId: string; title: string; body: string }]>(
    async () => true,
  );
  const fetchReport = jest.fn(async (_id: string) => ({
    target_type: 'record',
    reason: 'spam',
    created_at: '2026-11-23T03:00:00+00:00',
  }));
  const log = jest.fn();
  const d: NotifyOperatorDeps = { secret: SECRET, operatorUserId: OPERATOR, fetchReport, enqueue, log, ...over };
  return { d, enqueue, fetchReport, log };
}

describe('buildOperatorNotice', () => {
  it('SOC-R14: buildOperatorNotice에 detail·닉네임 없음', () => {
    const input = {
      target_type: 'record',
      reason: 'spam',
      created_at: '2026-11-23T03:00:00+00:00',
      detail: '비밀스러운 신고 내용',
      nickname: '작성자닉네임',
      video_path: 'g/c/r.mp4',
    };
    const n = buildOperatorNotice(input);
    expect(n.body).toBe('신고 1건: 기록 · 스팸 · 11/23 12:00');
    expect(n.title).toBe('부팅 신고 접수');
    const all = `${n.title} ${n.body}`;
    expect(all).not.toContain(input.detail);
    expect(all).not.toContain(input.nickname);
    expect(all).not.toContain('mp4');
  });

  it('SOC-R14: 대상·사유 이름을 쉬운 한국어로 쓰고, 모르는 값은 그대로 두지 않는다', () => {
    const at = '2026-11-23T15:05:00Z'; // KST 11/24 00:05
    expect(buildOperatorNotice({ target_type: 'message', reason: 'abuse', created_at: at }).body).toBe(
      '신고 1건: 메시지 · 욕설·괴롭힘 · 11/24 00:05',
    );
    expect(buildOperatorNotice({ target_type: 'message', reason: 'sexual', created_at: at }).body).toBe(
      '신고 1건: 메시지 · 음란물 · 11/24 00:05',
    );
    expect(buildOperatorNotice({ target_type: 'user', reason: 'violence', created_at: at }).body).toBe(
      '신고 1건: 사용자 · 폭력 · 11/24 00:05',
    );
    expect(buildOperatorNotice({ target_type: 'record', reason: 'other', created_at: at }).body).toBe(
      '신고 1건: 기록 · 기타 · 11/24 00:05',
    );
    // 예상하지 못한 값(직접 넣은 행 등)은 본문에 옮기지 않는다
    expect(buildOperatorNotice({ target_type: '<script>', reason: '임의 문구', created_at: 'x' }).body).toBe(
      '신고 1건: 알 수 없음 · 알 수 없음',
    );
  });
});

describe('handleNotifyOperator', () => {
  it('SOC-R14: 비밀이 맞지 않으면 운영자 푸시를 보내지 않음', async () => {
    const { d, enqueue, fetchReport } = deps();
    const body = JSON.stringify({ report_id: REPORT_ID });
    expect(await handleNotifyOperator(null, body, d)).toEqual({ status: 401 });
    expect(await handleNotifyOperator('Bearer wrong', body, d)).toEqual({ status: 401 });
    expect(await handleNotifyOperator(`Bearer ${SECRET}`, body, { ...d, secret: '' })).toEqual({ status: 401 });
    expect(fetchReport).not.toHaveBeenCalled();
    expect(enqueue).not.toHaveBeenCalled();
  });

  it('SOC-R14: 신고 id로 행을 읽어 운영자에게 푸시 한 건을 넣는다', async () => {
    const { d, enqueue, fetchReport, log } = deps();
    const r = await handleNotifyOperator(`Bearer ${SECRET}`, JSON.stringify({ report_id: REPORT_ID }), d);
    expect(r).toEqual({ status: 200 });
    expect(fetchReport).toHaveBeenCalledWith(REPORT_ID);
    expect(enqueue).toHaveBeenCalledWith({
      reportId: REPORT_ID,
      userId: OPERATOR,
      title: '부팅 신고 접수',
      body: '신고 1건: 기록 · 스팸 · 11/23 12:00',
    });
    expect(log).toHaveBeenCalledWith('notify-operator: queued 1');
    // 로그에 id·본문을 남기지 않는다
    expect(log.mock.calls.flat().join(' ')).not.toContain(REPORT_ID);
  });

  it('SOC-R14: 이미 알린 신고는 다시 알리지 않음(재알림과 겹친 깨우기)', async () => {
    const { d, enqueue, log } = deps();
    enqueue.mockResolvedValueOnce(false);
    const r = await handleNotifyOperator(`Bearer ${SECRET}`, JSON.stringify({ report_id: REPORT_ID }), d);
    expect(r).toEqual({ status: 200 });
    expect(log).toHaveBeenCalledWith('notify-operator: already notified');
    expect(log).not.toHaveBeenCalledWith('notify-operator: queued 1');
  });

  it('SOC-R14: 본문이 잘못됐거나 신고가 없거나 운영자 설정이 없으면 보내지 않는다', async () => {
    const auth = `Bearer ${SECRET}`;
    const ok = JSON.stringify({ report_id: REPORT_ID });

    const bad = deps();
    expect(await handleNotifyOperator(auth, 'not json', bad.d)).toEqual({ status: 400 });
    expect(await handleNotifyOperator(auth, JSON.stringify({ report_id: 'x' }), bad.d)).toEqual({ status: 400 });
    expect(await handleNotifyOperator(auth, JSON.stringify(null), bad.d)).toEqual({ status: 400 });
    expect(bad.enqueue).not.toHaveBeenCalled();

    const missing = deps({ fetchReport: jest.fn(async () => null) });
    expect(await handleNotifyOperator(auth, ok, missing.d)).toEqual({ status: 404 });
    expect(missing.enqueue).not.toHaveBeenCalled();

    const noOperator = deps({ operatorUserId: '' });
    expect(await handleNotifyOperator(auth, ok, noOperator.d)).toEqual({ status: 500 });
    expect(noOperator.fetchReport).not.toHaveBeenCalled();
    expect(noOperator.enqueue).not.toHaveBeenCalled();
    expect(noOperator.log).toHaveBeenCalledWith('notify-operator: operator not configured');
  });
});
