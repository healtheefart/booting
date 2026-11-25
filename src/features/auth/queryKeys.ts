// TanStack Query 키(conventions: 기능별 queryKeys.ts 한곳).
// 프로필 뮤테이션(온보딩 저장, 큰 글씨 토글) 뒤에는 `authKeys.profile(uid)`를 무효화한다.
export const authKeys = {
  all: ['auth'] as const,
  profile: (uid: string) => ['auth', 'profile', uid] as const,
};
