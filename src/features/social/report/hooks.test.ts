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

type MutationOptions = { mutationFn: (v: never) => Promise<unknown>; onSuccess: () => unknown };

it('SOC-R5: 신고 뮤테이션은 report_content를 부르고 성공하면 내 캐시에서 대상을 뺀다', async () => {
  const target = { type: 'comment' as const, id: 'c1' };
  useReportContent(target);
  const m = mockUseMutation.mock.calls.at(-1)?.[0] as MutationOptions;
  const input = { reason: 'spam', detail: null };
  await m.mutationFn(input as never);
  expect(reportContent).toHaveBeenCalledWith(mockClient, target, input);
  expect(hideReportedInCache).not.toHaveBeenCalled();
  m.onSuccess();
  expect(hideReportedInCache).toHaveBeenCalledWith(mockQueryClient, target);
});
