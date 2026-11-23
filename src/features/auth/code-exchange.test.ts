import { createCodeExchanger } from './code-exchange';

describe('createCodeExchanger', () => {
  it('AUTH-R2: 같은 code 두 번째 호출은 exchange를 부르지 않음', async () => {
    const exchange = jest.fn(async (code: string) => `session:${code}`);
    const run = createCodeExchanger(exchange);
    await expect(run('abc')).resolves.toBe('session:abc');
    await expect(run('abc')).resolves.toBeNull();
    expect(exchange).toHaveBeenCalledTimes(1);
  });

  it('AUTH-R2: 처리 중인 code가 동시에 다시 오면 null', async () => {
    let resolve: (v: string) => void = () => undefined;
    const exchange = jest.fn(
      () =>
        new Promise<string>((r) => {
          resolve = r;
        }),
    );
    const run = createCodeExchanger(exchange);
    const first = run('abc');
    await expect(run('abc')).resolves.toBeNull();
    resolve('s');
    await expect(first).resolves.toBe('s');
    expect(exchange).toHaveBeenCalledTimes(1);
  });

  it('AUTH-R2: 다른 code는 따로 교환한다', async () => {
    const exchange = jest.fn(async (code: string) => code);
    const run = createCodeExchanger(exchange);
    await run('a');
    await expect(run('b')).resolves.toBe('b');
    expect(exchange).toHaveBeenCalledTimes(2);
  });

  it('AUTH-R2: 교환이 실패하면 오류를 그대로 던지고, 같은 code는 다시 교환하지 않는다', async () => {
    const exchange = jest.fn(async (_code: string): Promise<string> => {
      throw new Error('bad code');
    });
    const run = createCodeExchanger(exchange);
    await expect(run('x')).rejects.toThrow('bad code');
    await expect(run('x')).resolves.toBeNull();
    expect(exchange).toHaveBeenCalledTimes(1);
  });
});
