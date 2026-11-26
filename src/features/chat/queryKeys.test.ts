import { chatKeys } from './queryKeys';

it('CHAT-R12: 채팅 쿼리 키는 그룹별 메시지와 안 읽은 수', () => {
  expect(chatKeys.messages('g1')).toEqual(['chat', 'messages', 'g1']);
  expect(chatKeys.unread()).toEqual(['chat', 'unread']);
});

it('CHAT-R10: 채팅 알림 끄기 상태는 그룹별 키', () => {
  expect(chatKeys.muted('g1')).toEqual(['chat', 'muted', 'g1']);
});
