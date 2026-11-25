// 챙겨주기 쿼리 키. 보내기·확인·그만 받기 뒤에는 careKeys.list(groupId)를 무효화한다.
export const careKeys = {
  list: (groupId: string) => ['care', 'list', groupId] as const,
  detail: (reminderId: string) => ['care', 'detail', reminderId] as const,
};
