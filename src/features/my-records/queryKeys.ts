// 내 기록 쿼리 키. 기록 INSERT가 성공하면 `all`을 무효화한다.
export const myRecordsKeys = {
  all: ['my-records'] as const,
  page: ['my-records', 'page'] as const,
  month: (m: string) => ['my-records', 'month', m] as const,
  day: (d: string) => ['my-records', 'day', d] as const,
};
