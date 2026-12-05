import { monthDay } from '@/src/features/challenges';

// 멤버별 하루 목록 문구(REEL-R14~R16). 터치 이름(접근성 레이블)은 *Label.
// 화면 오류는 이 문장만 쓴다. 서버 오류 글(e.message)이나 행 내용은 보이지 않는다(보안 검토 M7-T7).
export const memberDayStrings = {
  noRecordYet: '아직 기록 없음',
  emptyDay: '이날은 기록이 없어요',
  loading: '불러오고 있어요…',
  loadFailed: '불러오지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요.',
  retry: '다시 시도',
  retryLabel: '다시 시도하기',
  today: '오늘',
  dayTitle: (day: string, today: string) => (day === today ? '오늘' : monthDay(day)),
  prevDayLabel: '전날 보기',
  nextDayLabel: '다음 날 보기',
  soundOnLabel: '소리 켜기',
  soundOffLabel: '소리 끄기',
  expandLabel: '크게 보기',
  /** 재생하지 않는 칸을 누르면 재생한다(REEL-R16) */
  playLabel: (name: string) => `${name}의 하루 영상 재생하기`,
  /** 재생 중 칸의 글자판 낭독. 순서 다음에 메모, 그다음 시각·입력값 */
  clipLabel: (name: string, n: number, total: number, overlay: string, memo: string | null) =>
    memo ? `${name}, ${total}개 중 ${n}번째. ${memo}. ${overlay}` : `${name}, ${total}개 중 ${n}번째. ${overlay}`,
  expiredNotice: '보관 기간이 지난 영상',
  failedNotice: '불러오지 못한 클립',
} as const;
