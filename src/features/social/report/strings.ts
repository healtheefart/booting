// 신고 문구(SOC-R5). 사유 이름은 report-schema.ts(스펙 고정)에 있다. 터치 이름(접근성 레이블)은 *Label.
// 아래 문구는 M6 리디자인에서 다시 다듬는다.
export const reportStrings = {
  report: '신고',
  reportLabel: '이 내용 신고',
  /** 남의 콘텐츠 길게 누르기 메뉴를 여는 접근성 동작 이름 */
  menuAction: '신고·차단',
  title: '신고 사유를 골라 주세요',
  detailPlaceholder: '신고 사유를 적어 주세요',
  detailLabel: '기타 신고 사유 입력',
  counter: (remaining: number) => `${remaining}자 남음`,
  counterLabel: (remaining: number) => `${remaining}자 더 쓸 수 있어요`,
  submit: '신고하기',
  submitLabel: '신고 보내기',
  sending: '보내는 중…',
  back: '돌아가기',
  backLabel: '신고 그만두기',
  failed: '신고하지 못했어요. 잠시 뒤에 다시 해 주세요.',
} as const;
