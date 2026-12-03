// 내 기록 문구(MY-R1~R8). 터치 이름(접근성 레이블)은 *Label.
// 스펙·계획에 정해진 문구(uploading, mergeDay, viewReel, alreadyMerging, skippedNotice)는 그대로 둔다.
// 나머지는 작업자가 정한 임시 문구라서 사람이 확인한다.
export const strings = {
  uploading: '올리는 중',
  mergeDay: '이날 영상 합치기',
  viewReel: '하루 영상 보기',
  alreadyMerging: '이미 합치는 중이에요',

  title: '내 기록',
  viewGroupLabel: '보기 방식',
  calendar: '캘린더',
  calendarLabel: '캘린더로 보기',
  list: '목록',
  listLabel: '목록으로 보기',
  loading: '불러오고 있어요…',
  loadFailed: '불러오지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요.',
  retry: '다시 시도',
  retryLabel: '다시 시도하기',
  loadingMore: '더 불러오고 있어요…',
  emptyList: '아직 기록이 없어요',
  emptyListBody: '챌린지 탭에서 기록하면 여기에 모여요.',
  emptyListAction: '챌린지 탭으로',
  emptyListActionLabel: '챌린지 탭으로 가기',
  prevMonthLabel: '이전 달로 가기',
  nextMonthLabel: '다음 달로 가기',
  weekdays: ['일', '월', '화', '수', '목', '금', '토'],
  moreMarks: (n: number) => `+${n}`,
  dayBadDay: '날짜를 알 수 없어요',
  dayEmpty: '이 날의 기록이 없어요',
  backLabel: '뒤로 가기',
  expiredClip: '보관 기간이 지났어요',
  mergeDayLabel: '이날 영상을 합쳐서 저장하거나 공유하기',
  mergeNone: '합칠 수 있는 영상이 없어요',
  noRecords: '기록 없음',
  recordCount: (n: number) => `기록 ${n}개`,
  viewReelLabel: (title: string) => `${title}의 하루 영상 보기`,
} as const;

// 빠진 클립 수 안내는 합치기 바와 같은 문구라서 reel 쪽에 한 곳으로 둔다.
export { skippedNotice } from '@/src/features/reel';
