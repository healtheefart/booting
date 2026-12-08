import { noteState } from './note-state';

const expiresAt = '2026-12-08T10:00:00.000Z';

describe('noteState', () => {
  it('NOTE-R7: 답하지 않았고 기한 전이면 답장 기다림', () => {
    expect(noteState({ repliedAt: null, expiresAt }, new Date('2026-12-08T09:59:59.999Z'))).toBe('waiting');
  });

  it('NOTE-R7: 답했으면 기한이 지나도 답함', () => {
    expect(noteState({ repliedAt: '2026-12-08T09:00:00Z', expiresAt }, new Date('2026-12-09T00:00:00Z'))).toBe(
      'replied',
    );
  });

  it('NOTE-R7: 답하지 않고 만료 시각이 되면 답장 시간이 지났어요', () => {
    expect(noteState({ repliedAt: null, expiresAt }, new Date(expiresAt))).toBe('expired');
    expect(noteState({ repliedAt: null, expiresAt }, new Date('2026-12-08T10:00:00.001Z'))).toBe('expired');
  });
});
