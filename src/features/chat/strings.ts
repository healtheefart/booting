// 채팅 문구와 숫자. 같은 문구는 이 파일 한 곳에만 둔다.
export const CHAT_LIMITS = {
  /** 메시지 본문 최대 글자 수(앞뒤 공백을 뗀 코드포인트 수, DB messages_text_body_check와 같다) */
  bodyMax: 1000,
} as const;

export const chatStrings = {
  bodyTooLong: '1,000자까지 보낼 수 있어요',
} as const;
