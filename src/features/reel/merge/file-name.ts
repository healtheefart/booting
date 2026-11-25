import type { MergeRequest } from './types';

// 파일 이름에 쓸 수 없는 문자(/ \ : * ? " < > |)와 제어 문자(U+0000~U+001F, U+007F)
const UNSAFE = /[/\\:*?"<>|\u0000-\u001f\u007f]/g;

export function mergeFileName(req: MergeRequest): string {
  if (req.kind === 'day') return `booting_${req.dayKey}.mp4`;
  return `booting_${req.title.replace(UNSAFE, '_')}_${req.dayKey}.mp4`;
}
