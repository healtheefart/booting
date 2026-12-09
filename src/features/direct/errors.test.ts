import { RpcError } from '@/src/features/groups';

import { directErrorMessage, isDirectClosedError } from './errors';
import { directStrings as s } from './strings';

// groups·social index가 끌어오는 네이티브 저장소는 가짜로 바꾼다.
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

describe('direct errors', () => {
  it('SOC-R12: 1대1 방을 열 수 없을 때 차단·같은 그룹 아님 모두 같은 문구', () => {
    const blocked = directErrorMessage(new RpcError('direct_blocked'));
    const notShared = directErrorMessage(new RpcError('direct_not_shared_group'));
    expect(blocked).toBe(s.cannotOpen);
    expect(notShared).toBe(blocked);
    // 차단 사실이나 같은 그룹이 아니라는 이유가 드러나면 안 된다
    expect(blocked).not.toMatch(/차단|그룹/);
  });

  it('GRP-R23: 닫힌 방(direct_closed, 메시지 RLS 42501)은 "상대가 나가서" 문구', () => {
    expect(directErrorMessage(new RpcError('direct_closed'))).toBe(s.closed);
    expect(directErrorMessage({ code: 'P0001', message: 'direct_closed' })).toBe(s.closed);
    expect(directErrorMessage({ code: '42501', message: 'new row violates row-level security policy' })).toBe(s.closed);
    expect(isDirectClosedError({ code: '42501', message: 'x' })).toBe(true);
    expect(isDirectClosedError(new RpcError('direct_closed'))).toBe(true);
    expect(isDirectClosedError(new RpcError('direct_blocked'))).toBe(false);
    expect(isDirectClosedError(null)).toBe(false);
  });

  it('GRP-R22: 1대1 방에서 막힌 방장 기능·초대(direct_not_allowed)', () => {
    expect(directErrorMessage(new RpcError('direct_not_allowed'))).toBe(s.notAllowed);
  });

  it('모르는 오류는 그룹 공용 문구(그룹 RPC 문구가 있으면 그것)', () => {
    expect(directErrorMessage(new Error('boom'))).toBe('잠시 뒤에 다시 해 주세요.');
    expect(directErrorMessage(new RpcError('not_member'))).toBe('이 그룹의 멤버가 아니에요');
    expect(directErrorMessage('x')).toBe('잠시 뒤에 다시 해 주세요.');
  });

  it('GRP-R22: 방 이름 길이 거절(invalid_room_name)은 1~20자 안내', () => {
    expect(directErrorMessage(new RpcError('invalid_room_name'))).toBe(s.roomNameInvalid);
  });
});
