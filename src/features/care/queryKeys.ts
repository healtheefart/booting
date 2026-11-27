// 챙겨주기 쿼리 키. 무효화: 보내기 → list(groupId). 확인·취소 → list(groupId), detail(reminderId).
// 그만 받기·다시 받기 → list(groupId), detail(reminderId), stopped(groupId, senderId). reachable은 무효화하지 않는다.
// 푸시 "확인" 버튼으로 확인하면 어느 그룹 것인지 모르므로 all로 모두 다시 읽는다.
export const careKeys = {
  all: ['care'] as const,
  list: (groupId: string) => ['care', 'list', groupId] as const,
  detail: (reminderId: string) => ['care', 'detail', reminderId] as const,
  stopped: (groupId: string, senderId: string) => ['care', 'stopped', groupId, senderId] as const,
  reachable: (groupId: string, receiverId: string) => ['care', 'reachable', groupId, receiverId] as const,
};
