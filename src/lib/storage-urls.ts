import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';

// 비공개 버킷 파일의 서명 URL을 여러 개 한 번에 받는다(서명 URL 3600초, 요구 문서 공통 값).
const resultSchema = z.array(z.object({ path: z.string().nullable(), signedUrl: z.string().nullable() }));

/**
 * 경로 → 서명 URL. 못 받은 경로는 결과에 없다. 서버 오류나 모양이 틀린 응답은 빈 결과로 돌려
 * 화면이 기본 모양(이니셜 아바타 등)으로 떨어지게 한다.
 */
export async function createSignedUrlMap(
  client: SupabaseClient,
  bucket: string,
  paths: string[],
  expiresIn = 3600,
): Promise<Record<string, string>> {
  const unique = [...new Set(paths)];
  if (unique.length === 0) return {};
  const { data, error } = await client.storage.from(bucket).createSignedUrls(unique, expiresIn);
  if (error) return {};
  const parsed = resultSchema.safeParse(data);
  if (!parsed.success) return {};
  const map: Record<string, string> = {};
  for (const row of parsed.data) {
    if (row.path !== null && row.signedUrl !== null) map[row.path] = row.signedUrl;
  }
  return map;
}
