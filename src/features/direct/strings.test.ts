import { directStrings as s } from './strings';

// groups·social index가 끌어오는 네이티브 저장소는 가짜로 바꾼다.
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

describe('directStrings', () => {
  it('GRP-R21: 버튼 이름은 "1대1 채팅", 접근성 레이블에 상대 이름', () => {
    expect(s.open).toBe('1대1 채팅');
    expect(s.openLabel('엄마')).toBe('엄마님과 1대1 채팅 열기');
  });

  it('CHAT-R17: 알림 꺼짐 표시 문구', () => {
    expect(s.muted).toBe('알림 꺼짐');
  });
});
