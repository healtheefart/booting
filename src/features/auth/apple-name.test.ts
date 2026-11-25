import { appleDisplayName } from './apple-name';

describe('appleDisplayName', () => {
  it('AUTH-R12: 한국어 이름은 성+이름을 붙여 쓴다', () => {
    expect(appleDisplayName({ givenName: '부팅', familyName: '김' })).toBe('김부팅');
  });

  it('AUTH-R12: 영문 이름은 "이름 성"으로 공백을 넣는다', () => {
    expect(appleDisplayName({ givenName: 'John', familyName: 'Smith' })).toBe('John Smith');
  });

  it('AUTH-R12: 한쪽만 있거나 공백뿐이거나 없으면 있는 것만, 없으면 null', () => {
    expect(appleDisplayName({ givenName: ' John ', familyName: null })).toBe('John');
    expect(appleDisplayName({ givenName: null, familyName: '김' })).toBe('김');
    expect(appleDisplayName({ givenName: ' ', familyName: '' })).toBeNull();
    expect(appleDisplayName(null)).toBeNull();
    expect(appleDisplayName(undefined)).toBeNull();
  });
});
