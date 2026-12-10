// 채팅 문구와 숫자. 같은 문구는 이 파일 한 곳에만 둔다.
export const CHAT_LIMITS = {
  /** 메시지 본문 최대 글자 수(앞뒤 공백을 뗀 코드포인트 수, DB messages_text_body_check와 같다) */
  bodyMax: 1000,
  /** 한 번에 불러오는 메시지 수(CHAT-R4) */
  pageSize: 30,
  /** 다시 연결 뒤 빠진 메시지를 한 번에 받는 최대 수. 이만큼 왔으면 처음부터 다시 읽는다(CHAT-R3) */
  resyncMax: 100,
} as const;

export const chatStrings = {
  bodyTooLong: '1,000자까지 보낼 수 있어요',
  segment: {
    challenges: '챌린지',
    challengesLabel: '챌린지 목록 보기',
    chat: '채팅',
    chatLabel: '채팅 보기',
  },
  empty: '아직 대화가 없어요. 먼저 말을 걸어 보세요.',
  loading: '대화를 불러오고 있어요…',
  loadFailed: '대화를 불러오지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요.',
  retry: '다시 시도',
  retryLabel: '대화 다시 불러오기',
  loadingOlder: '이전 대화를 불러오고 있어요…',
  inputLabel: '메시지 입력',
  inputPlaceholder: '메시지를 적어 주세요',
  // 큰 글씨(최종 배율 1.5 이상)에서 입력창 폭이 좁을 때 쓰는 짧은 안내(#307)
  inputPlaceholderShort: '메시지',
  send: '보내기',
  sendLabel: '메시지 보내기',
  pending: '보내는 중',
  failed: '보내지 못했어요',
  resend: '다시 보내기',
  resendLabel: '이 메시지 다시 보내기',
  photo: '사진',
  photoLabel: '사진 보내기',
  photoPickFailed: '사진을 고르지 못했어요. 잠시 뒤에 다시 해 주세요.',
  photoLoadFailed: '사진을 불러오지 못했어요',
  /** 2MB를 넘어 보낼 수 없는 사진(#195, 사람 결정. M6 문구 정리 때 다시 본다) */
  photoTooLarge: '사진이 너무 커서 보낼 수 없어요',
  remove: '삭제',
  removeLabel: '보내지 못한 메시지 삭제',
  unknownSender: '알 수 없는 사용자',
  /** 접근성 레이블(CHAT-R9): '{닉네임}, {오전 9:12}, {본문}' */
  messageLabel: (name: string, time: string, body: string) => `${name}, ${time}, ${body}`,
  systemOpenHint: '눌러서 열기',
  recordGone: '이 기록은 볼 수 없어요',
  unreadLabel: (shown: string) => `안 읽은 메시지 ${shown}개`,
  muteTitle: '채팅 알림',
  muteHint: '끄면 이 그룹의 채팅과 활동 소식 알림이 오지 않아요.',
  muteFailed: '채팅 알림을 바꾸지 못했어요. 잠시 뒤에 다시 해 주세요.',
  /** OS 알림 권한이 꺼져 있을 때(CHAT-R10, 스펙 고정 문구) */
  notificationsOff: '알림이 꺼져 있어요. 알림을 받으려면 켜 주세요',
  // 큰 글씨에서 한 줄 배너에 보이는 짧은 문구. 화면 읽기는 위의 전체 문구를 읽는다(#307, CHAT-R10)
  notificationsOffShort: '알림 꺼짐',
  openSettings: '설정 열기',
  openSettingsLabel: '휴대폰 설정에서 알림 켜기',
  // 답장(CHAT-R19). 지워진·볼 수 없는 문구 넷은 스펙 고정이다.
  quoteDeletedMessage: '지워진 메시지예요',
  quoteDeletedRecord: '지워진 기록이에요',
  quoteHiddenMessage: '볼 수 없는 메시지예요',
  quoteHiddenRecord: '볼 수 없는 기록이에요',
  quoteLoading: '불러오고 있어요…',
  quoteLoadFailed: '답장한 내용을 불러오지 못했어요',
  /** 붙은 메시지의 접근성 레이블. 이름이 없으면(안내 메시지) 본문만 */
  quoteMessageLabel: (name: string | null, line: string) =>
    name ? `${name}의 메시지에 답장, ${line}` : `메시지에 답장, ${line}`,
  quoteRecordLabel: (name: string, title: string, time: string) => `${name}의 ${title} 기록에 답장, ${time}`,
  quoteMessageHint: '눌러서 원래 메시지로 가기',
  quoteRecordHint: '눌러서 하루 영상 보기',
  /** 촬영 시각: '12월 3일 오후 3:20' */
  quoteTime: (month: number, day: number, time: string) => `${month}월 ${day}일 ${time}`,
  replyClear: '×',
  replyClearLabel: '답장 떼기',
  /** 하루 영상·멤버별 하루 목록의 기록 [답장] */
  replyRecord: '답장',
  replyRecordLabel: '이 기록에 답장하기',
  replyOpenFailed: '채팅을 열지 못했어요. 잠시 뒤에 다시 해 주세요.',
} as const;
