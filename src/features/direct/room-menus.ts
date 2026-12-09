// 방 설정(그룹 정보 모달)에 보일 묶음. 1대1 방은 내 방 이름, 채팅 알림 끄기, 나가기만(GRP-R22): 초대·그룹 이름·멤버 관리·내보낸 멤버·삭제·위임이 없다.
// 권한은 DB가 다시 막는다(direct_not_allowed). 이 표는 화면에서 숨기는 것뿐이다.
export type RoomSettingsSections = {
  members: boolean;
  /** 나만 보는 방 이름(GRP-R22). 닫힌 방에서는 화면이 숨긴다(DB도 direct_closed로 막음) */
  roomName: boolean;
  chatMute: boolean;
  invite: boolean;
  /** 이름 바꾸기·내보낸 멤버·멤버 내보내기·방장 넘기기 */
  manage: boolean;
  leave: boolean;
  deleteRoom: boolean;
};

export function roomSettingsSections(kind: 'group' | 'direct', isOwner: boolean): RoomSettingsSections {
  if (kind === 'direct') {
    return {
      members: false,
      roomName: true,
      chatMute: true,
      invite: false,
      manage: false,
      leave: true,
      deleteRoom: false,
    };
  }
  return {
    members: true,
    roomName: false,
    chatMute: true,
    invite: true,
    manage: isOwner,
    leave: true,
    deleteRoom: isOwner,
  };
}
