import { runBarAction } from './bar-actions';

function fake(choose: 'ok' | 'permission_denied' = 'ok') {
  const calls: string[] = [];
  const runner = {
    cancel: jest.fn(async () => void calls.push('cancel')),
    choose: jest.fn(async (a: 'save' | 'share') => {
      calls.push(`choose:${a}`);
      return choose;
    }),
    dismiss: jest.fn(async () => void calls.push('dismiss')),
    retry: jest.fn(async () => {
      calls.push('retry');
      return { ok: true as const };
    }),
  };
  const openSettings = jest.fn(async () => void calls.push('settings'));
  return { runner, openSettings, calls };
}

describe('runBarAction', () => {
  it('MY-R6: [취소]는 합치기를 취소한다', async () => {
    const { runner, openSettings, calls } = fake();
    await expect(runBarAction('cancel', runner, openSettings)).resolves.toEqual({ saveDenied: false });
    expect(calls).toEqual(['cancel']);
  });

  it('MY-R5: [저장] [공유]는 실행기에 고른 동작을 알린다', async () => {
    const { runner, openSettings, calls } = fake();
    await runBarAction('save', runner, openSettings);
    await runBarAction('share', runner, openSettings);
    expect(calls).toEqual(['choose:save', 'choose:share']);
  });

  it('REEL-R6: 저장 권한이 거절되면 saveDenied를 알린다', async () => {
    const { runner, openSettings } = fake('permission_denied');
    await expect(runBarAction('save', runner, openSettings)).resolves.toEqual({ saveDenied: true });
  });

  it('REEL-R6: [설정 열기]는 기기 설정을 연다', async () => {
    const { runner, openSettings, calls } = fake();
    await runBarAction('settings', runner, openSettings);
    expect(calls).toEqual(['settings']);
  });

  it('REEL-R8: [다시 시도]는 같은 요청을 다시 시작하고 [닫기]는 안내를 닫는다', async () => {
    const { runner, openSettings, calls } = fake();
    await runBarAction('retry', runner, openSettings);
    await runBarAction('close', runner, openSettings);
    expect(calls).toEqual(['retry', 'dismiss']);
  });
});
