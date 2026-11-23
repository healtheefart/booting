import { groupNameSchema } from './group-name';

describe('groupNameSchema', () => {
  it('GRP-R17: 앞뒤 공백을 지운 값을 돌려준다', () => {
    expect(groupNameSchema.parse('  우리 가족 ')).toBe('우리 가족');
  });

  it('GRP-R17: 공백만 있는 이름은 거부하고 문구를 준다', () => {
    const r = groupNameSchema.safeParse('   ');
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe('그룹 이름은 1~20자로 정해 주세요');
  });

  it('GRP-R17: 1자·20자는 허용, 21자는 거부', () => {
    expect(groupNameSchema.safeParse('가').success).toBe(true);
    expect(groupNameSchema.safeParse('가'.repeat(20)).success).toBe(true);
    expect(groupNameSchema.safeParse('가'.repeat(21)).success).toBe(false);
  });

  it('GRP-R17: 길이는 코드 포인트로 센다(이모지 20개 허용)', () => {
    expect(groupNameSchema.safeParse('🏠'.repeat(20)).success).toBe(true);
  });
});
