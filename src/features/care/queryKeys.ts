// 챙겨주기 쿼리 키. 만들기·수정·수락·거절·그만 받기·확인 뒤에는 careKeys.list(groupId)를 무효화한다.
export const careKeys = {
  list: (groupId: string) => ['care', 'list', groupId] as const,
  detail: (reminderId: string) => ['care', 'detail', reminderId] as const,
};
