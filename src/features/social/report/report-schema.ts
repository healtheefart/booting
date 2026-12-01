import { z } from 'zod';

// 신고 사유(SOC-R5). 값은 DB(reports.reason, report_content)와 같고, 이름은 스펙 고정 문구다.
// 기타를 고르면 사유를 직접 적는다(앞뒤 공백 제외 1~200자). 앱 검증은 편의용이고 DB가 최종 판정한다.

export const REPORT_DETAIL_MAX = 200;

export const REPORT_REASONS = [
  { value: 'spam', label: '스팸' },
  { value: 'abuse', label: '욕설·괴롭힘' },
  { value: 'sexual', label: '음란물' },
  { value: 'violence', label: '폭력' },
  { value: 'other', label: '기타' },
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number]['value'];
/** 신고 대상. user는 숨기지 않고 저장·운영자 알림만 한다(결정 #20) */
export type ReportTarget = 'record' | 'comment' | 'message' | 'user';

const reasonValues = REPORT_REASONS.map((r) => r.value) as [ReportReason, ...ReportReason[]];

// DB char_length처럼 코드포인트로 센다
const count = (s: string): number => Array.from(s).length;

/** 시트 입력 → report_content 인자. 기타가 아니면 입력란 내용은 보내지 않는다(detail null) */
export const reportSchema = z
  .object({ reason: z.enum(reasonValues), detail: z.string().optional() })
  .transform(({ reason, detail }) => ({ reason, detail: reason === 'other' ? (detail ?? '').trim() : null }))
  .refine((v) => v.detail === null || (count(v.detail) >= 1 && count(v.detail) <= REPORT_DETAIL_MAX));

export type ReportInput = z.output<typeof reportSchema>;
