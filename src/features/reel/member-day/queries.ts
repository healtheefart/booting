import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';

import type { ChallengeField } from '@/src/features/challenges';
import { addDays } from '@/src/lib/day-key';
import { memberDisplayName } from '@/src/lib/member-label';
import { createSignedUrlMap } from '@/src/lib/storage-urls';

import { memoSchema } from '../parsers';
import type { ReelClip } from '../types';

// 멤버별 하루 목록(REEL-R14~R16) 읽기. 권한·차단·숨김은 DB 함수 member_day_clips(security invoker)가 정한다.
// 이 파일은 행을 사람 칸으로 묶고, 화면에 보이는 칸의 서명 URL만 받는다.
// 서명 URL·video_path·입력값은 로그에 남기지 않는다(보안 검토 M7-T7). 오류 문구도 행 내용을 담지 않는다.

const BUCKET = 'records';
const SIGNED_URL_SECONDS = 3600;

const fieldSchema = z.object({
  key: z.string(),
  label: z.string(),
  kind: z.enum(['number', 'text', 'select', 'boolean']),
  unit: z.string().nullable(),
  options: z.array(z.string()).nullable(),
});

const rowSchema = z.object({
  user_id: z.string(),
  display_name: z.string().nullable(),
  left: z.boolean(),
  record_id: z.string().nullable(),
  challenge_id: z.string().nullable(),
  challenge_title: z.string().nullable(),
  challenge_icon: z.string().nullable(),
  video_path: z.string().nullable(),
  thumb_path: z.string().nullable(),
  captured_at: z.string().nullable(),
  memo: memoSchema,
  values: z.record(z.string(), z.unknown()).nullable(),
  fields: z.array(fieldSchema).nullable(),
});

export type MemberDayRow = z.infer<typeof rowSchema>;

export type MemberClip = {
  recordId: string;
  challengeId: string;
  /** 기본 제목(challenges.title). 개인 제목은 쓰지 않는다(REEL-R15). */
  challengeTitle: string;
  challengeIcon: string | null;
  /** 보관 기간이 지났으면 null(REEL-R11처럼 건너뜀) */
  videoPath: string | null;
  thumbPath: string | null;
  capturedAt: string;
  memo: string | null;
  values: Record<string, unknown>;
  fields: ChallengeField[];
};

export type MemberDay = { userId: string; name: string; left: boolean; clips: MemberClip[] };

export function parseMemberDayRows(data: unknown): MemberDayRow[] {
  if (data === null || data === undefined) return [];
  return z.array(rowSchema).parse(data);
}

const toClip = (r: MemberDayRow): MemberClip | null => {
  if (r.record_id === null || r.challenge_id === null || r.captured_at === null) return null;
  return {
    recordId: r.record_id,
    challengeId: r.challenge_id,
    challengeTitle: r.challenge_title ?? '',
    challengeIcon: r.challenge_icon,
    videoPath: r.video_path,
    thumbPath: r.thumb_path,
    capturedAt: r.captured_at,
    memo: r.memo,
    values: r.values ?? {},
    fields: (r.fields ?? []).map((f, i) => ({ ...f, required: false, sort_order: i })),
  };
};

const time = (iso: string) => Date.parse(iso);

/**
 * 행(한 행 = 기록 하나, 기록 없는 사람은 record_id null 행 하나)을 사람 칸으로 묶는다.
 * 기록 있는 사람은 가장 최근 기록 순으로 위, 없는 사람은 받은 순서(닉네임 순)대로 아래. 한 사람 안은 찍은 시각 오름차순.
 */
export function groupMemberDays(rows: MemberDayRow[]): MemberDay[] {
  const byUser = new Map<string, MemberDay>();
  for (const r of rows) {
    let day = byUser.get(r.user_id);
    if (!day) {
      day = {
        userId: r.user_id,
        name: memberDisplayName({ nickname: r.display_name, left_at: r.left ? 'left' : null }),
        left: r.left,
        clips: [],
      };
      byUser.set(r.user_id, day);
    }
    const clip = toClip(r);
    if (clip) day.clips.push(clip);
  }
  const days = [...byUser.values()];
  for (const d of days) d.clips.sort((a, b) => time(a.capturedAt) - time(b.capturedAt));
  const last = (d: MemberDay) => time(d.clips[d.clips.length - 1]?.capturedAt ?? '');
  const withClips = days.filter((d) => d.clips.length > 0).sort((a, b) => last(b) - last(a));
  const without = days.filter((d) => d.clips.length === 0);
  return [...withClips, ...without];
}

/** 칸 재생 큐(createPlayerQueue)에 넣을 모양. 보관 기간이 지난 클립은 video_expired로 차례만 표시하고 건너뛴다. */
export function toReelClips(clips: MemberClip[]): ReelClip[] {
  return clips.map((c) => ({
    record_id: c.recordId,
    video_path: c.videoPath,
    thumb_path: c.thumbPath,
    duration_ms: 0,
    captured_at: c.capturedAt,
    values: c.values,
    video_expired: c.videoPath === null,
    memo: c.memo,
  }));
}

export type DayBounds = { today: string; min: string };

/** 날짜 화살표: 오늘보다 뒤로는 못 가고, 시작일(챌린지)·만든 날(그룹)보다 앞으로는 못 간다. */
export function dayNav(day: string, { today, min }: DayBounds): { canPrev: boolean; canNext: boolean } {
  // day_key는 'YYYY-MM-DD'라 문자열 비교가 날짜 비교와 같다.
  return { canPrev: day > min, canNext: day < today };
}

export function stepDay(day: string, delta: 1 | -1, bounds: DayBounds): string {
  const nav = dayNav(day, bounds);
  if (delta === 1 && !nav.canNext) return day;
  if (delta === -1 && !nav.canPrev) return day;
  return addDays(day, delta);
}

export type MemberDayScope = { groupId: string; challengeId: string | null };

/** 그날 그 그룹(또는 그 챌린지)의 사람 칸. 오류는 행 내용 없이 던진다. */
export async function fetchMemberDays(
  client: SupabaseClient,
  scope: MemberDayScope,
  day: string,
): Promise<MemberDay[]> {
  const { data, error } = await client.rpc('member_day_clips', {
    p_group_id: scope.groupId,
    p_challenge_id: scope.challengeId,
    p_day_key: day,
  });
  if (error) throw new Error('member_day_clips 실패');
  return groupMemberDays(parseMemberDayRows(data));
}

/** 한 칸(화면에 보이는 칸)의 영상·썸네일 서명 URL. 보관 기간이 지난 클립은 영상 경로가 없다. */
export async function signCellPaths(client: SupabaseClient, clips: MemberClip[]): Promise<Record<string, string>> {
  const paths = clips.flatMap((c) => [c.videoPath, c.thumbPath]).filter((p): p is string => p !== null);
  try {
    return await createSignedUrlMap(client, BUCKET, paths, SIGNED_URL_SECONDS);
  } catch {
    // createSignedUrlMap 오류 문구에는 서버 메시지가 들어갈 수 있어 버리고 일반 문구로 던진다.
    throw new Error('서명 URL 실패');
  }
}
