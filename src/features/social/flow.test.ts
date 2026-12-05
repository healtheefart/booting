import { rpcErrorCode, runOptimisticToggle } from './flow';
import { summarizeReactions, type ReactionSummary } from './reactions';

const start = (): ReactionSummary[] => summarizeReactions([{ kind: 'heart', user_id: 'other' }], 'me');
const heart = (s: ReactionSummary[]) => s.find((x) => x.kind === 'heart')!;

function setup(call: () => Promise<void>) {
  let state: ReactionSummary[] | undefined = start();
  const seen: ReactionSummary[][] = [];
  const invalidate = jest.fn();
  const order: string[] = [];
  const cancel = jest.fn(async () => {
    order.push('cancel');
  });
  const deps = {
    getCurrent: (): ReactionSummary[] | undefined => state,
    cancel,
    setSummary: (s: ReactionSummary[]) => {
      order.push('set');
      state = s;
      seen.push(s);
    },
    call,
    invalidate,
  };
  return { deps, get: () => state!, seen, invalidate, cancel, order };
}

describe('rpcErrorCode', () => {
  it('SOC-R4: 메시지에 든 코드를 꺼낸다', () => {
    expect(rpcErrorCode(new Error('not_member'))).toBe('not_member');
    expect(rpcErrorCode({ message: 'invalid_reaction' })).toBe('invalid_reaction');
    expect(rpcErrorCode({ message: 'P0001: invalid_target' })).toBe('invalid_target');
  });
  it('SOC-R1: 모르는 오류는 unknown', () => {
    expect(rpcErrorCode(new Error('Network request failed'))).toBe('unknown');
    expect(rpcErrorCode('x')).toBe('unknown');
    expect(rpcErrorCode(null)).toBe('unknown');
  });
});

describe('runOptimisticToggle', () => {
  it('SOC-R1: 누르는 즉시 화면에 반영하고, 성공하면 다시 읽도록 무효화한다', async () => {
    let release!: () => void;
    const s = setup(() => new Promise<void>((r) => (release = r)));
    const p = runOptimisticToggle('heart', s.deps);
    await Promise.resolve(); // 읽기 취소를 기다린 직후
    await Promise.resolve();
    expect(heart(s.get())).toMatchObject({ mine: true, count: 2 });
    release();
    expect(await p).toEqual({ ok: true });
    expect(s.invalidate).toHaveBeenCalledTimes(1);
    expect(heart(s.get())).toMatchObject({ mine: true, count: 2 });
  });

  it('SOC-R1: 다시 누르면 취소(내가 누른 것을 끈다)', async () => {
    const s = setup(async () => {});
    await runOptimisticToggle('heart', s.deps);
    await runOptimisticToggle('heart', s.deps);
    expect(heart(s.get())).toMatchObject({ mine: false, count: 1 });
  });

  it('SOC-R1: 실패하면 되돌리고 오류 문구를 돌려준다', async () => {
    const s = setup(async () => {
      throw new Error('not_member');
    });
    const r = await runOptimisticToggle('heart', s.deps);
    expect(r).toEqual({ ok: false, message: '그룹 멤버만 남길 수 있어요' });
    expect(heart(s.get())).toMatchObject({ mine: false, count: 1 });
    expect(s.seen).toHaveLength(2);
    expect(s.invalidate).toHaveBeenCalledTimes(1);
  });

  it('SOC-R1: 낙관적 갱신 전에 진행 중인 다시 읽기를 취소한다', async () => {
    const s = setup(async () => {});
    await runOptimisticToggle('heart', s.deps);
    expect(s.cancel).toHaveBeenCalledTimes(1);
    expect(s.order.slice(0, 2)).toEqual(['cancel', 'set']);
  });

  it('SOC-R1: 실패 뒤에도 서버 값으로 맞추려고 다시 읽는다(최종 상태는 다시 읽기가 정한다)', async () => {
    const s = setup(async () => {
      throw new Error('Network request failed');
    });
    await runOptimisticToggle('heart', s.deps);
    expect(s.invalidate).toHaveBeenCalledTimes(1);
  });

  it('SOC-R1: 네트워크 실패는 일반 문구로 되돌린다', async () => {
    const s = setup(async () => {
      throw new Error('Network request failed');
    });
    const r = await runOptimisticToggle('fire', s.deps);
    expect(r).toEqual({ ok: false, message: '잠시 뒤에 다시 해 주세요.' });
    expect(s.get()).toEqual(start());
  });

  it('SOC-R1: 아직 읽어 오지 못했어도 서버를 부르고 끝나면 다시 읽는다(낙관 반영과 읽기 취소만 건너뜀)', async () => {
    const call = jest.fn(async () => {});
    const s = setup(call);
    s.deps.getCurrent = () => undefined;
    expect(await runOptimisticToggle('heart', s.deps)).toEqual({ ok: true });
    expect(call).toHaveBeenCalledTimes(1);
    expect(s.invalidate).toHaveBeenCalledTimes(1);
    expect(s.cancel).not.toHaveBeenCalled();
    expect(s.seen).toHaveLength(0);
  });

  it('SOC-R1: 아직 읽어 오지 못했을 때 서버가 실패하면 문구를 돌려주고 다시 읽는다', async () => {
    const s = setup(async () => {
      throw new Error('not_member');
    });
    s.deps.getCurrent = () => undefined;
    expect(await runOptimisticToggle('heart', s.deps)).toEqual({ ok: false, message: '그룹 멤버만 남길 수 있어요' });
    expect(s.invalidate).toHaveBeenCalledTimes(1);
    expect(s.seen).toHaveLength(0);
  });
});
