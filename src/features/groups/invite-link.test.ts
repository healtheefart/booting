import { parseInviteUrl } from '@/src/lib/deeplink';
import { inviteLink, inviteShareMessage } from './invite-link';

describe('invite-link', () => {
  it('GRP-R5: 링크는 booting://invite/{code} 형식이고 딥링크 파서가 다시 읽는다', () => {
    const link = inviteLink('abcDEF123456');
    expect(link).toBe('booting://invite/abcDEF123456');
    expect(parseInviteUrl(link)).toBe('abcDEF123456');
  });

  it('GRP-R5: 공유 문구에는 그룹 이름과 링크가 들어간다', () => {
    const msg = inviteShareMessage('우리 가족', 'abcDEF123456');
    expect(msg).toContain('우리 가족');
    expect(msg).toContain('booting://invite/abcDEF123456');
  });
});

describe('inviteLink 도메인', () => {
  const OLD = process.env.EXPO_PUBLIC_WEB_ORIGIN;
  afterEach(() => {
    if (OLD === undefined) delete process.env.EXPO_PUBLIC_WEB_ORIGIN;
    else process.env.EXPO_PUBLIC_WEB_ORIGIN = OLD;
  });

  it('GRP-R19: 도메인이 있으면 https 링크, 파서가 다시 읽는다', () => {
    process.env.EXPO_PUBLIC_WEB_ORIGIN = 'https://booting.example';
    const link = inviteLink('abcDEF123456');
    expect(link).toBe('https://booting.example/invite/abcDEF123456');
    expect(parseInviteUrl(link)).toBe('abcDEF123456');
  });
});
