import type { SupabaseClient } from '@supabase/supabase-js';

import { createSignedUrlMap } from '@/src/lib/storage-urls';

import { parseDayClipRows, parseMonthRows, parseRecordRows } from './parsers';
import type { MyDayClipRow, MyMonthRow, MyRecordRow } from './types';

// 내 기록 읽기. RPC가 본인 기록만 돌려준다(MY-R1). 서명할 경로는 RPC 결과의 thumb_path뿐이다(보안 검토).
// 썸네일 서명 URL은 1시간(3600초). 오류는 던진다.
const BUCKET = 'records';
const SIGNED_URL_SECONDS = 3600;

/** 목록 한 페이지의 행 수(서버 상한 50 이하) */
export const RECORDS_PAGE_SIZE = 20;

/** 앞 페이지 마지막 행의 (captured_at, record_id) */
export type RecordsCursor = { capturedAt: string; id: string };

export type RecordsPage = {
  rows: MyRecordRow[];
  /** thumb_path → 서명 URL */
  urls: Record<string, string>;
  /** 더 없으면 null */
  nextCursor: RecordsCursor | null;
};

export type DayClips = { rows: MyDayClipRow[]; urls: Record<string, string> };

const signThumbs = (client: SupabaseClient, rows: { thumb_path: string | null }[]) =>
  createSignedUrlMap(
    client,
    BUCKET,
    rows.flatMap((r) => (r.thumb_path === null ? [] : [r.thumb_path])),
    SIGNED_URL_SECONDS,
  );

/** 'YYYY-MM' 달의 기록(날짜·챌린지마다 한 행, MY-R3) */
export async function fetchMonth(client: SupabaseClient, month: string): Promise<MyMonthRow[]> {
  const { data, error } = await client.rpc('my_records_by_month', { p_month: `${month}-01` });
  if (error) throw new Error(error.message);
  return parseMonthRows(data);
}

/** 내 기록 최신순 한 페이지(MY-R2). 첫 페이지는 cursor null. */
export async function fetchRecordsPage(
  client: SupabaseClient,
  cursor: RecordsCursor | null,
  limit: number = RECORDS_PAGE_SIZE,
): Promise<RecordsPage> {
  const { data, error } = await client.rpc('my_records_page', {
    p_cursor_captured_at: cursor?.capturedAt ?? null,
    p_cursor_id: cursor?.id ?? null,
    p_limit: limit,
  });
  if (error) throw new Error(error.message);
  const rows = parseRecordRows(data);
  const last = rows[rows.length - 1];
  const nextCursor = last && rows.length >= limit ? { capturedAt: last.captured_at, id: last.record_id } : null;
  return { rows, urls: await signThumbs(client, rows), nextCursor };
}

/** 그날 내 기록을 모든 챌린지에 걸쳐 촬영 시각순으로(MY-R4) */
export async function fetchDayClips(client: SupabaseClient, day: string): Promise<DayClips> {
  const { data, error } = await client.rpc('my_day_clips', { p_day: day });
  if (error) throw new Error(error.message);
  const rows = parseDayClipRows(data);
  return { rows, urls: await signThumbs(client, rows) };
}
