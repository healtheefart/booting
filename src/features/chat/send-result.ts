// 메시지 보내기 결과 판단(CHAT-R2).
// 다시 보내기는 같은 id로 INSERT한다. 첫 요청이 실제로는 저장됐는데 응답만 못 받은 경우
// 두 번째 INSERT는 unique 위반(23505)이 되므로, 이것은 저장 성공으로 본다.

export function isAlreadySaved(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: unknown }).code === '23505';
}
