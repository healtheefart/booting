// 1대1 방 문구(GRP-R21~R24, CHAT-R17). 같은 문구는 이 파일 한 곳에만 둔다.
// "1대1 채팅"·"알림 꺼짐"은 스펙 고정. 거절·닫힌 방 문구는 2026-12-07 조정자 결정(M8-1대1방-안내문구 A, #284).
// 차단 사실이 드러나면 안 되므로(SOC-R12) "차단"·"같은 그룹" 같은 이유는 문구에 넣지 않는다.
export const directStrings = {
  open: '1대1 채팅',
  openLabel: (name: string) => `${name}님과 1대1 채팅 열기`,
  /** direct_blocked·direct_not_shared_group 공통(SOC-R12) */
  cannotOpen: '지금은 1대1 채팅을 시작할 수 없어요',
  /** 닫힌 1대1 방(direct_closed, 메시지 RLS 42501)과 닫힌 방 입력칸 자리(GRP-R23) */
  closed: '상대가 나가서 더 보낼 수 없어요',
  /** 1대1 방에서 막힌 방장 기능·초대(direct_not_allowed) */
  notAllowed: '1대1 채팅에서는 할 수 없어요',
  /** 채팅 알림을 끈 방 표시(CHAT-R17) */
  muted: '알림 꺼짐',
  // 나만 보는 방 이름(GRP-R22). 문구는 M8-T12에서 정함(결정 요청 M8-1대1방이름-문구)
  roomName: '방 이름',
  roomNameHint: '나에게만 보여요. 비우면 상대 이름으로 보여요',
  roomNameLabel: '방 이름 바꾸기',
  roomNameSave: '저장',
  roomNameSaveLabel: '방 이름 저장하기',
  roomNameSaving: '저장하고 있어요…',
  /** 21자 이상(invalid_room_name) */
  roomNameInvalid: '방 이름은 1~20자로 정해 주세요',
};
