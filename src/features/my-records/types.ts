import type { FieldKind } from '@/src/features/challenges';

// 내 기록 RPC 행 타입(MY-R1~R5). 마이그레이션 20261123000301_my_records.sql의 returns table과 같은 이름이다.
// 생성 DB 타입(src/lib/database.types.ts)은 나중에 다시 만든다(사람 게이트). 그때까지 손으로 맞춘다.

export type MyRecordField = {
  key: string;
  label: string;
  kind: FieldKind;
  unit: string | null;
  sort_order: number;
};

/** `my_records_page` 행(MY-R2 목록) */
export type MyRecordRow = {
  record_id: string;
  challenge_id: string;
  group_id: string;
  /** 1대1 방은 null. 화면은 방 이름 표로 채운다(GRP-R24) */
  group_name: string | null;
  title: string;
  custom_title: string | null;
  icon: string | null;
  captured_at: string;
  day_key: string;
  values: Record<string, unknown>;
  fields: MyRecordField[];
  thumb_path: string | null;
};

/** `my_records_by_month` 행(MY-R3 캘린더) */
export type MyMonthRow = {
  day_key: string;
  challenge_id: string;
  icon: string | null;
  record_count: number;
};

/** `my_day_clips` 행(MY-R4 날짜 상세, MY-R5 합치기) */
export type MyDayClipRow = {
  record_id: string;
  challenge_id: string;
  group_id: string;
  /** 1대1 방은 null. 화면은 방 이름 표로 채운다(GRP-R24) */
  group_name: string | null;
  title: string;
  custom_title: string | null;
  icon: string | null;
  captured_at: string;
  values: Record<string, unknown>;
  fields: MyRecordField[];
  video_path: string | null; // 보관 기간이 지나면 null
  thumb_path: string | null;
  duration_ms: number;
  video_expired: boolean;
};

/** `my_challenge_cards`에서 만든 챌린지 정보(챌린지 id → 제목·아이콘·그룹 이름). 그룹 이름은 1대1 방이면 방 이름 표로 채운 값 */
export type ChallengeInfo = Record<
  string,
  { title: string; custom_title: string | null; icon: string | null; group_name: string }
>;
