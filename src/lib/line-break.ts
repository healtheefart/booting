// #245: Android 줄 나눔은 한글을 글자 단위로 끊는다("…까/지"). 단어 단위(phrase) 줄 나눔은 Android 13+
// LineBreakConfig가 필요한데 React Native가 노출하지 않는다. 그래서 한글이 든 단어의 글자 사이에
// 보이지 않는 줄바꿈 금지 문자(U+2060 WORD JOINER, UAX#14 WJ)를 넣어 띄어쓰기에서만 줄이 바뀌게 한다.
// 한 단어가 한 줄보다 길면 Android가 글자 단위로 끊으므로 넘치지 않는다.

export const WORD_JOINER = '⁠';

// 글자·숫자가 이어진 덩어리. 문장부호·이모지·결합 문자·줄바꿈 금지 문자는 덩어리를 끊는다.
const WORD_RUN = /[\p{L}\p{N}]+/gu;
const HANGUL = /\p{Script=Hangul}/u;

/** 한글이 든 단어 안 글자 사이에 줄바꿈 금지 문자를 넣는다. 여러 번 적용해도 결과가 같다. */
export function keepHangulWords(text: string): string {
  return text.replace(WORD_RUN, (run) => (HANGUL.test(run) ? Array.from(run).join(WORD_JOINER) : run));
}
