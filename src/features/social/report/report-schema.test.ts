import { REPORT_DETAIL_MAX, REPORT_REASONS, reportSchema } from './report-schema';

describe('reportSchema', () => {
  it('SOC-R5: reportSchema 사유·200자', () => {
    // 사유는 5종(스팸, 욕설·괴롭힘, 음란물, 폭력, 기타)
    expect(REPORT_REASONS.map((r) => r.value)).toEqual(['spam', 'abuse', 'sexual', 'violence', 'other']);
    expect(REPORT_REASONS.map((r) => r.label)).toEqual(['스팸', '욕설·괴롭힘', '음란물', '폭력', '기타']);
    expect(REPORT_DETAIL_MAX).toBe(200);

    for (const reason of ['spam', 'abuse', 'sexual', 'violence'] as const) {
      expect(reportSchema.safeParse({ reason }).success).toBe(true);
    }
    expect(reportSchema.safeParse({ reason: 'hate' }).success).toBe(false);

    // 기타는 사유를 직접 1~200자(앞뒤 공백 제외) 적는다
    expect(reportSchema.safeParse({ reason: 'other' }).success).toBe(false);
    expect(reportSchema.safeParse({ reason: 'other', detail: '   ' }).success).toBe(false);
    expect(reportSchema.safeParse({ reason: 'other', detail: '광고' }).success).toBe(true);
    expect(reportSchema.safeParse({ reason: 'other', detail: 'ㄱ'.repeat(200) }).success).toBe(true);
    expect(reportSchema.safeParse({ reason: 'other', detail: 'ㄱ'.repeat(201) }).success).toBe(false);
    // 글자 수는 DB(char_length)처럼 코드포인트로 센다(이모지 1개 = 1자)
    expect(reportSchema.safeParse({ reason: 'other', detail: '😀'.repeat(200) }).success).toBe(true);

    // 앞뒤 공백을 떼고 넘긴다
    expect(reportSchema.parse({ reason: 'other', detail: '  광고  ' })).toEqual({ reason: 'other', detail: '광고' });
    // 기타가 아니면 입력란 내용은 보내지 않는다
    expect(reportSchema.parse({ reason: 'spam', detail: '남은 글' })).toEqual({ reason: 'spam', detail: null });
  });
});
