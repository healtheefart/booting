// 랭킹 화면 문구(쉬운 한국어). "랭킹이 꺼졌어요"는 스펙(09 design) 문구다. 나머지는 초안이다.
export const rankingStrings = {
  title: '랭킹',
  entry: '랭킹 보기',
  entryLabel: '이 챌린지의 랭킹 보기',
  off: '랭킹이 꺼졌어요',
  empty: '아직 순위가 없어요.',
  overBudgetBadge: '예산 초과',
  me: '나',
  rowLabel: (rank: number, name: string, metric: string, isMe: boolean) =>
    `${rank}위 ${isMe ? '나, ' : ''}${name}, ${metric}`,
  avatarLabel: (name: string) => `${name} 프로필 사진`,
  unknownName: '이름을 알 수 없어요',
  statsTitle: '내 통계',
  statsDays: (n: number) => `기록한 날 ${n}일`,
  statsStreak: (n: number) => `연속 ${n}일`,
  statsSpent: (formatted: string) => `사용 ${formatted}`,
  loading: '불러오고 있어요…',
  loadFailed: '불러오지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요.',
  retry: '다시 시도',
  retryLabel: '다시 시도하기',
  back: '뒤로',
  backLabel: '뒤로 가기',
};
