import { z } from 'zod';

import type { MyDayClipRow, MyMonthRow, MyRecordRow } from './types';

// 내 기록 RPC 응답을 좁힌다(생성 DB 타입이 아직 없다). 마이그레이션 20261123000301의 returns table과 같다.

const fieldSchema = z.object({
  key: z.string(),
  label: z.string(),
  kind: z.enum(['number', 'text', 'select', 'boolean']),
  unit: z.string().nullable(),
  sort_order: z.number(),
});

const recordSchema = z.object({
  record_id: z.string(),
  challenge_id: z.string(),
  group_id: z.string(),
  group_name: z.string().nullable(), // 1대1 방은 null(GRP-R24)
  title: z.string(),
  custom_title: z.string().nullable(),
  icon: z.string().nullable(),
  captured_at: z.string(),
  day_key: z.string(),
  values: z.record(z.string(), z.unknown()),
  fields: z.array(fieldSchema),
  thumb_path: z.string().nullable(),
});

const monthSchema = z.object({
  day_key: z.string(),
  challenge_id: z.string(),
  icon: z.string().nullable(),
  record_count: z.number(),
});

const dayClipSchema = z.object({
  record_id: z.string(),
  challenge_id: z.string(),
  group_id: z.string(),
  group_name: z.string().nullable(), // 1대1 방은 null(GRP-R24)
  title: z.string(),
  custom_title: z.string().nullable(),
  icon: z.string().nullable(),
  captured_at: z.string(),
  values: z.record(z.string(), z.unknown()),
  fields: z.array(fieldSchema),
  video_path: z.string().nullable(),
  thumb_path: z.string().nullable(),
  duration_ms: z.number(),
  video_expired: z.boolean(),
});

export function parseRecordRows(data: unknown): MyRecordRow[] {
  if (data === null || data === undefined) return [];
  return z.array(recordSchema).parse(data);
}

export function parseMonthRows(data: unknown): MyMonthRow[] {
  if (data === null || data === undefined) return [];
  return z.array(monthSchema).parse(data);
}

export function parseDayClipRows(data: unknown): MyDayClipRow[] {
  if (data === null || data === undefined) return [];
  return z.array(dayClipSchema).parse(data);
}
