import { skippedNotice, strings } from './strings';

describe('strings', () => {
  it('MY-R5, R7 문구', () => {
    expect(strings.uploading).toBe('올리는 중');
    expect(strings.mergeDay).toBe('이날 영상 합치기');
    expect(strings.viewReel).toBe('하루 영상 보기');
    expect(strings.alreadyMerging).toBe('이미 합치는 중이에요');
    expect(skippedNotice(2)).toBe('보관 기간이 지난 영상 2개는 빼고 합쳤어요');
  });

  it('MY-R3, R4: 칸 +N, 기록 개수, 하루 영상 보기 이름(접근성 레이블)', () => {
    expect(strings.moreMarks(2)).toBe('+2');
    expect(strings.recordCount(3)).toBe('기록 3개');
    expect(strings.viewReelLabel('걷기')).toBe('걷기의 하루 영상 보기');
  });

  it('C-304: 목록 빈 상태는 챌린지 탭으로 안내하고 버튼을 둔다', () => {
    expect(strings.emptyList).toBe('아직 기록이 없어요');
    expect(strings.emptyListBody).toBe('챌린지 탭에서 기록하면 여기에 모여요.');
    expect(strings.emptyListAction).toBe('챌린지 탭으로');
    expect(strings.emptyListActionLabel).toBe('챌린지 탭으로 가기');
    expect('prevMonth' in strings).toBe(false);
    expect('nextMonth' in strings).toBe(false);
  });
});
