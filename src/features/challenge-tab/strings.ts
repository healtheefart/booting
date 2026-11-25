import type { CardFilter } from './types';

// 챌린지 탭 문구(CTAB-R3, R4, R7, R10).

const TYPE_NAME = { proof: '인증형', budget: '예산형', accumulate: '누적형' } as const;

export const EMPTY_ALL_MESSAGE = '참여 중인 챌린지가 없어요. 그룹에서 챌린지를 만들거나 참여해 보세요';

export function emptyMessage(type: CardFilter): string {
  return type === 'all' ? EMPTY_ALL_MESSAGE : `진행 중인 ${TYPE_NAME[type]} 챌린지가 없어요`;
}

/** '2026-11-25' → '11/25' */
export function monthDay(dayKey: string): string {
  const [, m = '', d = ''] = dayKey.split('-');
  return `${Number(m)}/${Number(d)}`;
}

export const strings = {
  startsOn: (dayKey: string) => `${monthDay(dayKey)} 시작`,
  recordableFrom: (dayKey: string) => `${monthDay(dayKey)}부터 기록할 수 있어요`,
  nextRecordAt: (hhmm: string) => `다음 기록은 ${hhmm}부터`,
  /** 다음 기록 시각이 내일(KST 달력 날짜 기준)이면. `ampm`은 'AM 04:00' 꼴 */
  nextRecordTomorrow: (ampm: string) => `다음 기록은 내일 ${ampm}부터`,
  ended: '끝난 챌린지예요',
  todayCount: (n: number) => `오늘 ${n}번 기록`,
  todayNone: '오늘 아직 안 함',
  todayAmount: (amount: string) => `오늘 ${amount}`,
} as const;

// 화면 문구(CTAB-R1, R4, R5, R7, R10). 터치 이름(접근성 레이블)은 *Label.
export const screenStrings = {
  title: '챌린지',
  settings: '설정',
  settingsLabel: '설정 열기',
  loading: '불러오고 있어요…',
  loadFailed: '불러오지 못했어요. 인터넷을 확인하고 다시 해 주세요.',
  retry: '다시 시도',
  retryLabel: '다시 시도하기',
  filterAll: '전체',
  filterProof: '인증형',
  filterBudget: '예산형',
  filterAccumulate: '누적형',
  filterLabel: (name: string) => `${name} 챌린지만 보기`,
  filterGroupLabel: '챌린지 형식 고르기',
  record: '기록하기',
  recordLabel: (title: string) => `${title} 기록하기`,
  openLabel: (title: string, group: string) => `${title}, ${group} 그룹. 챌린지 열기`,
  goGroups: '그룹 보기',
  goGroupsLabel: '그룹 탭으로 가기',
} as const;
