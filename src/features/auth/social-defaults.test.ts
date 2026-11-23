import { socialDefaults } from './social-defaults';

describe('socialDefaults', () => {
  it('AUTH-R12: 카카오 nickname·profile_image를 기본값으로 쓴다', () => {
    expect(socialDefaults({ nickname: '엄마', profile_image: 'https://k.example/p.jpg' })).toEqual({
      nickname: '엄마',
      avatarUrl: 'https://k.example/p.jpg',
    });
  });

  it('AUTH-R12: 구글 name·picture를 기본값으로 쓴다', () => {
    expect(socialDefaults({ name: '홍길동', picture: 'https://g.example/a.png' })).toEqual({
      nickname: '홍길동',
      avatarUrl: 'https://g.example/a.png',
    });
  });

  it("AUTH-R12: 구글 name 'A' 는 빈칸", () => {
    expect(socialDefaults({ name: 'A', picture: 'https://g.example/a.png' }).nickname).toBe('');
  });

  it('AUTH-R12: 12자를 넘는 소셜 닉네임은 빈칸', () => {
    expect(socialDefaults({ nickname: '가'.repeat(13) }).nickname).toBe('');
  });

  it('AUTH-R12: 앞뒤 공백은 지워서 채운다', () => {
    expect(socialDefaults({ nickname: '  아빠  ' }).nickname).toBe('아빠');
  });

  it('AUTH-R12: 값이 없거나 형식이 틀리면 빈 닉네임과 null 아바타', () => {
    expect(socialDefaults(null)).toEqual({ nickname: '', avatarUrl: null });
    expect(socialDefaults(undefined)).toEqual({ nickname: '', avatarUrl: null });
    expect(socialDefaults('x')).toEqual({ nickname: '', avatarUrl: null });
    expect(socialDefaults({ nickname: 3, picture: 7 })).toEqual({ nickname: '', avatarUrl: null });
    expect(socialDefaults({ picture: '' })).toEqual({ nickname: '', avatarUrl: null });
  });
});
