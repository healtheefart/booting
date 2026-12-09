import { chatStrings } from '@/src/features/chat';

import { directPartner, emptyRoomTitle, roomTitle, roomTitles } from './room-title';

// groups·social index가 끌어오는 네이티브 저장소는 가짜로 바꾼다.
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

describe('roomTitle', () => {
  it('GRP-R24: 그룹은 그룹 이름을 쓴다', () => {
    expect(roomTitle({ kind: 'group', name: '우리 가족' })).toBe('우리 가족');
  });

  it('GRP-R24: 1대1 방은 방 이름 대신 상대 이름을 쓴다', () => {
    expect(roomTitle({ kind: 'direct', name: null, partner: { nickname: '엄마', left: false, deleted: false } })).toBe(
      '엄마',
    );
  });

  it('GRP-R24: 상대가 나갔으면 "<이름> (나감)"', () => {
    expect(roomTitle({ kind: 'direct', name: null, partner: { nickname: '엄마', left: true, deleted: false } })).toBe(
      '엄마 (나감)',
    );
  });

  it('GRP-R24: 상대가 탈퇴했으면 "탈퇴한 사용자"', () => {
    expect(roomTitle({ kind: 'direct', name: null, partner: { nickname: '엄마', left: true, deleted: true } })).toBe(
      '탈퇴한 사용자',
    );
  });

  it('GRP-R24: 내 방 이름이 있으면 그것을 보여 준다', () => {
    const partner = { nickname: '엄마', left: false, deleted: false };
    expect(roomTitle({ kind: 'direct', name: null, partner, myName: '우리 엄마' })).toBe('우리 엄마');
    expect(roomTitle({ kind: 'direct', name: null, partner, myName: null })).toBe('엄마');
    // 일반 그룹은 그룹 이름 그대로
    expect(roomTitle({ kind: 'group', name: '우리 가족', myName: '몰래' })).toBe('우리 가족');
  });

  it('GRP-R24: 상대가 나갔거나 탈퇴했으면 내 방 이름은 숨긴다', () => {
    expect(
      roomTitle({
        kind: 'direct',
        name: null,
        partner: { nickname: '엄마', left: true, deleted: false },
        myName: '우리 엄마',
      }),
    ).toBe('엄마 (나감)');
    expect(
      roomTitle({
        kind: 'direct',
        name: null,
        partner: { nickname: '엄마', left: true, deleted: true },
        myName: '우리 엄마',
      }),
    ).toBe('탈퇴한 사용자');
  });

  it('상대 정보를 아직 읽지 못했으면 빈 문자열(이름 칸을 비워 둔다)', () => {
    expect(roomTitle({ kind: 'direct', name: null })).toBe('');
    expect(roomTitle({ kind: 'group', name: null })).toBe('');
  });
});

describe('directPartner', () => {
  it('GRP-R24: 방 정보에서 상대 표시용 값을 만든다. 닉네임을 모르면 대체 이름', () => {
    const base = {
      partnerId: 'u2',
      nickname: '엄마',
      avatar_url: null,
      left: false,
      deleted: false,
      closed: false,
      myName: null,
    };
    expect(directPartner(base)).toEqual({ nickname: '엄마', left: false, deleted: false });
    expect(directPartner({ ...base, nickname: null })).toEqual({
      nickname: '알 수 없는 사용자',
      left: false,
      deleted: false,
    });
    expect(directPartner(undefined)).toBeUndefined();
  });
});

describe('roomTitles', () => {
  it('GRP-R24: 방 id → 보일 이름. 1대1 방은 상대 이름, 정보가 없으면 빈 문자열', () => {
    const rooms = [
      { id: 'g1', kind: 'group' as const, name: '우리 가족' },
      { id: 'd1', kind: 'direct' as const, name: null },
      { id: 'd2', kind: 'direct' as const, name: null },
    ];
    const info = {
      d1: {
        partnerId: null,
        nickname: null,
        avatar_url: null,
        left: true,
        deleted: true,
        closed: true,
        myName: '몰래',
      },
      d3: {
        partnerId: 'u3',
        nickname: '아빠',
        avatar_url: null,
        left: false,
        deleted: false,
        closed: false,
        myName: '울 아빠',
      },
    };
    const withD3 = [...rooms, { id: 'd3', kind: 'direct' as const, name: null }];
    expect(roomTitles(withD3, info)).toEqual({ g1: '우리 가족', d1: '탈퇴한 사용자', d2: '', d3: '울 아빠' });
  });
});

describe('emptyRoomTitle', () => {
  it('GRP-R21: 넘겨받은 이름이 있으면 그 이름, 없으면 읽은 상대 닉네임', () => {
    expect(emptyRoomTitle('엄마', undefined)).toBe('엄마');
    expect(emptyRoomTitle(undefined, { nickname: '아빠' })).toBe('아빠');
    expect(emptyRoomTitle('', { nickname: '아빠' })).toBe('아빠');
  });

  it('상대 이름을 읽을 수 없으면 "알 수 없는 사용자", 읽는 중이면 빈 칸', () => {
    expect(emptyRoomTitle(undefined, null)).toBe(chatStrings.unknownSender);
    expect(emptyRoomTitle(undefined, { nickname: null })).toBe(chatStrings.unknownSender);
    expect(emptyRoomTitle(undefined, undefined)).toBe('');
  });
});
