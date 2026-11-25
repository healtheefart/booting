import { mergeFileName } from './file-name';

const reel = (title: string) =>
  ({ kind: 'reel', challengeId: 'c', userId: 'u', dayKey: '2026-11-23', title, intent: 'save' }) as const;

it('REEL-R6: 하루 영상 이름 booting_<제목>_<YYYY-MM-DD>.mp4', () => {
  expect(mergeFileName(reel('아침 운동'))).toBe('booting_아침 운동_2026-11-23.mp4');
});

it('REEL-R6: 파일 이름에 쓸 수 없는 문자와 제어 문자는 _', () => {
  expect(mergeFileName(reel('a/b:c'))).toBe('booting_a_b_c_2026-11-23.mp4');
  expect(mergeFileName(reel('\\*?"<>|'))).toBe('booting_' + '_'.repeat(7) + '_2026-11-23.mp4');
  expect(mergeFileName(reel('x\u0000y\u001fz\u007f'))).toBe('booting_x_y_z__2026-11-23.mp4');
});

it('MY-R5: 날짜 전체는 booting_<YYYY-MM-DD>.mp4', () => {
  expect(mergeFileName({ kind: 'day', dayKey: '2026-11-23', intent: 'share' })).toBe('booting_2026-11-23.mp4');
});
