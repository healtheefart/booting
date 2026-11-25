import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { displayTitle, type ChallengeField, type MyRecordTime, type RecordLimit } from '@/src/features/challenges';

// 촬영 모달이 한 번에 읽는 것: 챌린지, 입력 항목, 내 제목, 내 기록(기록 제한 안내용).
// 서버 응답은 zod로 좁혀서 쓴다(생성 타입이 아직 없다). 읽기는 RLS가 같은 그룹 멤버·본인만 통과시킨다.

const fieldSchema = z.object({
  key: z.string(),
  label: z.string(),
  kind: z.enum(['number', 'text', 'select', 'boolean']),
  unit: z.string().nullable(),
  options: z.array(z.string()).nullable(),
  required: z.boolean(),
  sort_order: z.number(),
});

const recordLimitSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('none') }),
  z.object({ mode: z.literal('per_day'), value: z.number() }),
  z.object({ mode: z.literal('interval'), value: z.number() }),
]);

const challengeSchema = z.object({
  id: z.string(),
  group_id: z.string(),
  title: z.string(),
  icon: z.string().nullable(),
  type: z.enum(['proof', 'budget', 'accumulate']),
  record_limit: recordLimitSchema,
  metric_field_id: z.string().nullable(),
});

const fieldRowSchema = fieldSchema.extend({ id: z.string() });
const participantSchema = z.object({ custom_title: z.string().nullable() });
const myRecordSchema = z.object({ id: z.string(), captured_at: z.string(), day_key: z.string() });

export type RecordContext = {
  challengeId: string;
  groupId: string;
  /** 내 화면 제목(내 제목이 있으면 그것, 없으면 기본 제목) */
  title: string;
  icon: string | null;
  fields: ChallengeField[];
  /** 예산형 집계 항목 key. 이 항목은 0 이상만 받는다(CHL-R18). */
  nonNegativeKey: string | undefined;
  recordLimit: RecordLimit;
  /** 서버에 있는 내 기록(최근 것부터). 대기열 기록은 화면에서 `withQueuedRecords`로 더한다. */
  myRecords: MyRecordTime[];
};

export const parseMyRecordTimes = (rows: unknown): MyRecordTime[] => z.array(myRecordSchema).parse(rows);

export function parseRecordContext(
  challengeRow: unknown,
  fieldRows: unknown,
  participantRow: unknown,
  myRecords: MyRecordTime[] = [],
): RecordContext {
  const c = challengeSchema.parse(challengeRow);
  const rows = z.array(fieldRowSchema).parse(fieldRows);
  const me = participantSchema.parse(participantRow);
  const sorted = [...rows].sort((a, b) => a.sort_order - b.sort_order);
  const metricKey = c.type === 'budget' ? sorted.find((f) => f.id === c.metric_field_id)?.key : undefined;
  return {
    challengeId: c.id,
    groupId: c.group_id,
    title: displayTitle(c, me),
    icon: c.icon,
    fields: sorted.map(({ id: _id, ...field }) => field),
    nonNegativeKey: metricKey,
    recordLimit: c.record_limit,
    myRecords,
  };
}

/** 챌린지가 없거나 내가 참여자가 아니면 null */
export async function fetchRecordContext(
  client: SupabaseClient,
  challengeId: string,
  userId: string,
): Promise<RecordContext | null> {
  const [challenge, fields, me, mine] = await Promise.all([
    client
      .from('challenges')
      .select('id, group_id, title, icon, type, record_limit, metric_field_id')
      .eq('id', challengeId)
      .maybeSingle(),
    client
      .from('challenge_fields')
      .select('id, key, label, kind, unit, options, required, sort_order')
      .eq('challenge_id', challengeId)
      .order('sort_order'),
    client
      .from('challenge_participants')
      .select('custom_title')
      .eq('challenge_id', challengeId)
      .eq('user_id', userId)
      .maybeSingle(),
    // 기록 제한 판정에는 오늘 기록과 가장 최근 기록이면 충분하다(하루 상한 30개).
    client
      .from('records')
      .select('id, captured_at, day_key')
      .eq('challenge_id', challengeId)
      .eq('user_id', userId)
      .order('captured_at', { ascending: false })
      .limit(60),
  ]);
  for (const r of [challenge, fields, me, mine]) if (r.error) throw r.error;
  if (challenge.data === null || me.data === null) return null;
  return parseRecordContext(challenge.data, fields.data, me.data, parseMyRecordTimes(mine.data));
}
