import { directStrings } from './strings';
import { roomNameInput } from './room-name';

describe('roomNameInput', () => {
  it('GRP-R22: 앞뒤 공백을 뺀 1~20자를 저장할 이름으로 돌려준다', () => {
    expect(roomNameInput('  우리 엄마 ')).toEqual({ ok: true, name: '우리 엄마' });
    expect(roomNameInput('가'.repeat(20))).toEqual({ ok: true, name: '가'.repeat(20) });
  });

  it('GRP-R22: 비우면 이름을 지운다(null, 다시 상대 이름)', () => {
    expect(roomNameInput('')).toEqual({ ok: true, name: null });
    expect(roomNameInput('   ')).toEqual({ ok: true, name: null });
  });

  it('GRP-R22: 21자 이상은 문구와 함께 거부한다', () => {
    expect(roomNameInput('가'.repeat(21))).toEqual({ ok: false, message: directStrings.roomNameInvalid });
  });
});
