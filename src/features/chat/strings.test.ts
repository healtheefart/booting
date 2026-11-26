import { chatStrings } from './strings';

it('CHAT-R10: 알림 꺼짐 안내는 스펙 고정 문구', () => {
  expect(chatStrings.notificationsOff).toBe('알림이 꺼져 있어요. 챙겨주기를 받으려면 켜 주세요');
});
