import { roomNameOf } from './room-name';

describe('roomNameOf', () => {
  it('GRP-R24: 그룹 이름이 있으면 그것, 1대1 방(이름 null)은 방 id → 이름 표에서 찾는다', () => {
    expect(roomNameOf('g1', '우리 가족', { g1: '다른 이름' })).toBe('우리 가족');
    expect(roomNameOf('d1', null, { d1: '엄마' })).toBe('엄마');
  });

  it('표가 없거나 아직 그 방이 없으면 빈 문자열', () => {
    expect(roomNameOf('d1', null)).toBe('');
    expect(roomNameOf('d1', null, {})).toBe('');
  });
});
