import { skippedNotice, strings } from './strings';

describe('strings', () => {
  it('MY-R5, R7 문구', () => {
    expect(strings.uploading).toBe('올리는 중');
    expect(strings.mergeDay).toBe('이날 영상 합치기');
    expect(strings.viewReel).toBe('하루 영상 보기');
    expect(strings.alreadyMerging).toBe('이미 합치는 중이에요');
    expect(skippedNotice(2)).toBe('보관 기간이 지난 영상 2개는 빼고 합쳤어요');
  });
});
