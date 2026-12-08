import { routeForPush } from '@/src/lib/push/route';

import { noteReplyRoute } from './routes';

describe('noteReplyRoute', () => {
  it('NOTE-R5: [답장하기]와 쪽지 푸시는 같은 답장 화면으로 간다', () => {
    const noteId = '11111111-1111-4111-8111-111111111111';
    const roomId = '22222222-2222-4222-8222-222222222222';
    expect(noteReplyRoute(noteId, roomId)).toBe(`/(modals)/note-reply/${noteId}?roomId=${roomId}`);
    expect(routeForPush({ kind: 'note', noteId, roomId })).toBe(noteReplyRoute(noteId, roomId));
  });
});
