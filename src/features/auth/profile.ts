import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';

// profiles 행(본인 것만 읽힌다, AUTH-R10). 서버 응답은 zod로 좁혀서 쓴다.
const profileSchema = z.object({
  id: z.string(),
  nickname: z.string().nullable(),
  avatar_url: z.string().nullable(),
  large_text: z.boolean(),
  age_confirmed_at: z.string().nullable(),
});

export type Profile = z.infer<typeof profileSchema>;

export function parseProfile(row: unknown): Profile {
  return profileSchema.parse(row);
}

const COLUMNS = 'id, nickname, avatar_url, large_text, age_confirmed_at';

/** 행이 없으면 null. 서버·네트워크 오류는 던진다(오류를 "온보딩 전"으로 착각하지 않게). */
export async function fetchProfile(client: SupabaseClient, uid: string): Promise<Profile | null> {
  const { data, error } = await client.from('profiles').select(COLUMNS).eq('id', uid).maybeSingle();
  if (error) throw error;
  return data === null ? null : parseProfile(data);
}

export async function updateLargeText(client: SupabaseClient, uid: string, largeText: boolean): Promise<void> {
  const { error } = await client.from('profiles').update({ large_text: largeText }).eq('id', uid);
  if (error) throw error;
}
