// 로그인한 사용자가 바뀌었는지 판정한다(AUTH-R9). 로그아웃 버튼을 누르지 않아도 세션이 끝나거나(토큰 취소·만료)
// 다른 계정으로 바뀌면, 사용자 id가 없는 쿼리 키(그룹 목록·상세 등)에 남은 이전 사용자 데이터를 비워야 한다.
// `prev`가 undefined이면 아직 세션을 한 번도 확인하지 않은 것이다.

export function shouldResetOnUserChange(prev: string | null | undefined, next: string | null): boolean {
  // 로그인 전(null)에서 로그인하는 것은 바뀐 것으로 보지 않는다. 로그인 전에 받아 둔 초대 코드를 지키기 위해서다(GRP-R6).
  if (typeof prev !== 'string') return false;
  return prev !== next;
}
