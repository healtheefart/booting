import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';

// 비공개 버킷 파일의 서명 URL을 여러 개 한 번에 받는다(서명 URL 3600초, 요구 문서 공통 값).
const resultSchema = z.array(z.object({ path: z.string().nullable(), signedUrl: z.string().nullable() }));

/**
 * 경로 → 서명 URL. 파일이 없어 못 받은 경로는 결과에 없다. 경로가 없으면 서버를 부르지 않고 빈 결과다.
 * 서버·네트워크 오류나 모양이 틀린 응답은 던진다. 빈 결과를 돌려주면 쿼리 캐시에 오래 남아
 * 네트워크가 돌아와도 사진·영상이 안 보이기 때문이다. 화면은 오류일 때 기본 모양(이니셜 아바타 등)으로 떨어진다.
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
  if (error) throw new Error(`서명 URL을 받지 못했어요: ${error.message}`);
  const parsed = resultSchema.safeParse(data);
  if (!parsed.success) throw new Error('서명 URL 응답 모양이 달라요');
  const map: Record<string, string> = {};
  for (const row of parsed.data) {
    if (row.path !== null && row.signedUrl !== null) map[row.path] = row.signedUrl;
  }
  return map;
}
