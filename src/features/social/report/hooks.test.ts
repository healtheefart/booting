import { hideReportedInCache } from './hide-in-cache';
import { useReportContent } from './hooks';
import { reportContent } from './queries';

const mockClient = { tag: 'client' };
const mockQueryClient = { tag: 'qc' };
const mockUseMutation = jest.fn((o: unknown) => o);
jest.mock('@/src/lib/supabase', () => ({ getSupabase: () => mockClient }));
jest.mock('./queries', () => ({ reportContent: jest.fn(async () => {}) }));
jest.mock('./hide-in-cache', () => ({ hideReportedInCache: jest.fn() }));
jest.mock('@tanstack/react-query', () => ({
  useMutation: (o: unknown) => mockUseMutation(o),
  useQueryClient: () => mockQueryClient,
}));

type MutationOptions = { mutationFn: (v: never) => Promise<unknown> };
const lastMutation = () => mockUseMutation.mock.calls.at(-1)?.[0] as MutationOptions;
const input = { reason: 'spam', detail: null };

beforeEach(() => jest.clearAllMocks());

it('SOC-R5: 신고 뮤테이션은 report_content를 부르고 성공하면 내 캐시에서 대상을 뺀다', async () => {
  const target = { type: 'comment' as const, id: 'c1' };
  useReportContent(target);
  await lastMutation().mutationFn(input as never);
  expect(reportContent).toHaveBeenCalledWith(mockClient, target, input);
  expect(hideReportedInCache).toHaveBeenCalledWith(mockQueryClient, { type: 'comment', ids: ['c1'] });
});

it('SOC-R5: 하루 영상 신고는 클립마다 report_content를 부르고, 일부 실패면 성공한 것만 숨기고 실패로 끝난다', async () => {
  jest.mocked(reportContent).mockImplementation(async (_c, t) => {
    if (t.id === 'r2') throw new Error('network');
  });
  useReportContent({ type: 'record', ids: ['r1', 'r2', 'r3'] });
  await expect(lastMutation().mutationFn(input as never)).rejects.toThrow('report_partial');
  expect(jest.mocked(reportContent).mock.calls.map((c) => c[1])).toEqual([
    { type: 'record', id: 'r1' },
    { type: 'record', id: 'r2' },
    { type: 'record', id: 'r3' },
  ]);
  expect(hideReportedInCache).toHaveBeenCalledWith(mockQueryClient, { type: 'record', ids: ['r1', 'r3'] });

  // 모두 실패하면 캐시를 건드리지 않는다
  jest.clearAllMocks();
  jest.mocked(reportContent).mockRejectedValue(new Error('network'));
  useReportContent({ type: 'record', ids: ['r1'] });
  await expect(lastMutation().mutationFn(input as never)).rejects.toThrow('report_partial');
  expect(hideReportedInCache).not.toHaveBeenCalled();
});
