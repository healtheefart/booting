import { rpcErrorMessage } from './errors';

describe('rpcErrorMessage', () => {
  it('GRP-R7: 만료된 초대 문구', () => {
    expect(rpcErrorMessage('invite_expired')).toBe('만료된 초대예요. 새 링크를 요청해 주세요');
  });

  it('GRP-R7: 없는 초대 코드 문구', () => {
    expect(rpcErrorMessage('invite_not_found')).toBe('초대를 찾을 수 없어요. 새 링크를 요청해 주세요');
  });

  it('GRP-R8: 인원이 가득 찬 그룹 문구', () => {
    expect(rpcErrorMessage('group_full')).toBe('그룹 인원이 가득 찼어요. 그룹은 30명까지 들어갈 수 있어요');
  });

  it('GRP-R18: 그룹 수 상한 문구', () => {
    expect(rpcErrorMessage('group_limit_reached')).toBe('그룹은 10개까지 들어갈 수 있어요');
  });

  it('GRP-R20: 내보낸 멤버 재입장 문구', () => {
    expect(rpcErrorMessage('banned_from_group')).toBe('이 그룹에 들어갈 수 없어요');
  });

  it('GRP-R3/R17: 멤버 아님·이름 규칙 문구', () => {
    expect(rpcErrorMessage('not_member')).toBe('이 그룹의 멤버가 아니에요');
    expect(rpcErrorMessage('invalid_group_name')).toBe('그룹 이름은 1~20자로 정해 주세요');
  });

  it('GRP-R12: not_owner 문구', () => {
    expect(rpcErrorMessage('not_owner')).toBe('방장만 할 수 있어요');
  });

  it('GRP-R7: 알 수 없는 코드는 다시 시도 안내', () => {
    expect(rpcErrorMessage('something_else')).toBe('잠시 후 다시 시도해 주세요');
    expect(rpcErrorMessage('')).toBe('잠시 후 다시 시도해 주세요');
    expect(rpcErrorMessage('toString')).toBe('잠시 후 다시 시도해 주세요');
  });
});
