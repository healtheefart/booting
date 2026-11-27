import { deleteRecord } from './delete-record';
import { useDeleteRecord } from './use-delete-record';

const mockClient = { tag: 'client' };
jest.mock('@/src/lib/supabase', () => ({ getSupabase: () => mockClient }));
const mockUseMutation = jest.fn((o: unknown) => o);
jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useMutation: (o: unknown) => mockUseMutation(o),
  useQueryClient: () => ({ invalidateQueries: jest.fn() }),
}));
jest.mock('./delete-record', () => ({
  ...jest.requireActual('./delete-record'),
  deleteRecord: jest.fn(async () => undefined),
}));

it('REC-R12: 훅은 deleteRecord에 이어진다', async () => {
  useDeleteRecord();
  const o = mockUseMutation.mock.calls.at(-1)?.[0] as { mutationFn: (v: unknown) => Promise<void> };
  await o.mutationFn({ recordId: 'r1', challengeId: 'c1' });
  expect(deleteRecord).toHaveBeenCalledWith(mockClient, 'r1');
});
