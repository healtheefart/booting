import { nicknameSchema } from './nickname';

const MSG = '닉네임은 2~12자로 정해 주세요';

describe('nicknameSchema', () => {
  it('AUTH-R4: 앞뒤 공백을 지운 값을 돌려준다', () => {
    expect(nicknameSchema.parse(' 가나 ')).toBe('가나');
  });

  it('AUTH-R4: 공백 제거 후 1자(" a ")는 거부하고 문구를 준다', () => {
    const r = nicknameSchema.safeParse(' a ');
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe(MSG);
  });

  it('AUTH-R4: 빈 값과 공백만 있는 값은 거부', () => {
    expect(nicknameSchema.safeParse('').success).toBe(false);
    expect(nicknameSchema.safeParse('    ').success).toBe(false);
  });

  it('AUTH-R4: 12자는 허용, 13자는 거부', () => {
    expect(nicknameSchema.safeParse('가'.repeat(12)).success).toBe(true);
    const r = nicknameSchema.safeParse('가'.repeat(13));
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe(MSG);
  });

  it('AUTH-R4: 길이는 DB char_length처럼 코드 포인트로 센다(이모지 12개 허용)', () => {
    expect(nicknameSchema.safeParse('😀'.repeat(12)).success).toBe(true);
    expect(nicknameSchema.safeParse('😀'.repeat(13)).success).toBe(false);
  });

  it('AUTH-R4: 문자열이 아니면 거부', () => {
    expect(nicknameSchema.safeParse(123).success).toBe(false);
  });
});
