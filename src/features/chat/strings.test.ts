import { chatStrings } from './strings';

it('CHAT-R10: 알림 꺼짐 안내는 스펙 고정 문구', () => {
  expect(chatStrings.notificationsOff).toBe('알림이 꺼져 있어요. 알림을 받으려면 켜 주세요');
  // #307: 큰 글씨(최종 배율 1.5 이상)에서 쓰는 짧은 문구. 화면 읽기는 위의 전체 문구를 읽는다.
  expect(chatStrings.notificationsOffShort).toBe('알림 꺼짐');
  expect(chatStrings.inputPlaceholderShort).toBe('메시지');
});
