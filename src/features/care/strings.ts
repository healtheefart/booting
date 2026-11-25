// 챙겨주기 보내기 폼에서 쓰는 문구(CARE-R11, R12, R15). 일정 말(요일·시각·매일)은 쓰지 않는다(ADR-0022).
export const CARE_MESSAGE_EXAMPLES = ['약 드세요', '식사하셨어요?', '물 드세요'] as const;

export const CARE_MESSAGES = {
  receiver: '받는 사람을 골라 주세요',
  interval: '간격은 1~60분으로 정해 주세요',
  repeats: '횟수는 1~10회로 정해 주세요',
  message: '메시지는 1~50자로 써 주세요',
  emoji: '고를 수 없는 이모지예요',
} as const;

export const CARE_LIMITS = { messageMax: 50, intervalMax: 60, repeatsMax: 10 } as const;
