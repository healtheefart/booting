// 챙겨주기 폼에서 쓰는 문구(CARE-R10~R12).
export const CARE_MESSAGE_EXAMPLES = ['약 드세요', '식사하셨어요?', '물 드세요'] as const;

export const CARE_MESSAGES = {
  receiver: '받는 사람을 골라 주세요',
  days: '요일을 하나 이상 골라 주세요',
  daysDuplicate: '같은 요일이 두 번 있어요',
  times: '시각을 하나 이상 정해 주세요',
  timeFormat: '시각은 09:00처럼 정해 주세요',
  timesDuplicate: '같은 시각이 두 번 있어요',
  timesMax: '시각은 10개까지 정할 수 있어요',
  interval: '간격은 1~60분으로 정해 주세요',
  repeats: '횟수는 1~10회로 정해 주세요',
  message: '문구는 1~50자로 써 주세요',
} as const;

export const CARE_LIMITS = { messageMax: 50, intervalMax: 60, repeatsMax: 10, timesMax: 10 } as const;
