// 챌린지 알림 화면 문구(CHL-R19, R22, R23). 쉬운 한국어로 쓴다(core-beliefs 4).

export const WEEKDAY_NAMES = ['월', '화', '수', '목', '금', '토', '일'] as const;

export const alarmStrings = {
  sectionTitle: '챌린지 알림 (선택)',
  dawnNote: '새벽 4시 전 알림은 전날 기록을 알려요',
  alarmTitle: (n: number) => `알림 ${n}`,
  /** 요일 칩 접근성 레이블. 요일 번호는 1(월)~7(일) */
  weekdayLabel: (n: number, day: string) => `알림 ${n} ${day}요일`,
  hour: '시',
  minute: '분',
  hourLabel: (n: number) => `알림 ${n} 시 (0~23)`,
  minuteLabel: (n: number) => `알림 ${n} 분 (0~59)`,
  remove: '지우기',
  removeLabel: (n: number) => `알림 ${n} 지우기`,
  add: '알림 더하기',
  addLabel: '알림 더하기',
  limitNote: '알림은 3개까지 정할 수 있어요',
  repeatTitle: '다시 알림',
  repeatOff: '끔',
  repeatOffLabel: '다시 알림 끔',
  repeatInterval: (min: number) => `${min}분`,
  repeatIntervalLabel: (min: number) => `다시 알림 ${min}분마다`,
  repeatCount: (n: number) => `${n}번`,
  repeatCountLabel: (n: number) => `다시 알림 ${n}번 더`,
  save: '알림 저장',
  saving: '저장하고 있어요…',
  saveLabel: '챌린지 알림 저장',
  saved: '알림을 저장했어요',
  loadFailed: '알림을 불러오지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요.',
  /** 챌린지는 만들었지만 알림 저장이 실패했을 때(만들기 화면) */
  createAlarmFailed: '챌린지는 만들었어요. 알림은 저장하지 못했으니 챌린지 고치기에서 다시 정해 주세요.',
  errors: {
    weekdays: '알림마다 요일을 하나 이상 골라 주세요',
    time: '시는 0~23, 분은 0~59 사이 숫자로 적어 주세요',
    tooMany: '알림은 3개까지 정할 수 있어요',
    overlap: '같은 요일, 같은 시각의 알림이 겹쳐요',
    repeat: '다시 알림 간격과 횟수를 다시 골라 주세요',
    invalid: '알림 내용을 다시 확인해 주세요',
  },
  /** 알림 버튼 이름(CHL-R22) */
  actions: { record: '기록하기', dismiss: '무시' },
};
