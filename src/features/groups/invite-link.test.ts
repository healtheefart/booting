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
