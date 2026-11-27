import type { SupabaseClient } from '@supabase/supabase-js';
import { randomUUID } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
// 합친 하루 영상을 사진 앱에 "저장"만 한다(쓰기 전용 권한, REEL-R6). 갤러리에서 고르거나 읽지 않는다(core-beliefs 3).
// 이 파일만 쓰기 API(Asset, requestPermissionsAsync)를 import할 수 있다. 읽기 API는 eslint가 막는다(eslint.config.js, #88).
import { Asset, requestPermissionsAsync } from 'expo-media-library';
import { shareAsync } from 'expo-sharing';
import { z } from 'zod';

import * as ClipMerger from '@/modules/clip-merger';
import { createSignedUrlMap } from '@/src/lib/storage-urls';

import type { MergeClip, MergeDeps } from './runner';
import type { MergeRequest } from './types';

// 영상 서명 URL은 1시간(3600초)이다(REEL-R13)
const BUCKET = 'records';
const SIGNED_URL_SECONDS = 3600;

const dayClipSchema = z.object({
  record_id: z.string(),
  challenge_id: z.string(),
  captured_at: z.string(),
  video_path: z.string().nullable(), // 보관 기간이 지나면 null
});

const reelClipSchema = z.object({
  record_id: z.string(),
  captured_at: z.string(),
  video_path: z.string().nullable(),
});

type Row = { record_id: string; captured_at: string; video_path: string | null };
const toClip = (r: Row): MergeClip => ({ recordId: r.record_id, videoPath: r.video_path, capturedAt: r.captured_at });

// 서버 오류 원문은 넘기지 않는다. 실행기가 내려받기 실패(download_failed)로 바꾼다.
const listError = () => new Error('list_clips_failed');

// expo-file-system 내려받기 실패 메시지의 HTTP 상태(iOS "response has status 403", Android "response has status: 403")
const HTTP_STATUS = /status:?\s*(\d{3})\b/;

/**
 * 내려받기 실패를 서명 URL이 없는 새 오류로 바꾼다. HTTP 오류면 숫자 `status`를 붙인다(403이면 실행기가 다시 서명한다).
 * 원래 오류는 메시지에 URL이 들어 있을 수 있어 cause로도 남기지 않는다.
 */
function downloadError(err: unknown, aborted: boolean): Error {
  if (aborted) return Object.assign(new Error('download_aborted'), { name: 'AbortError' });
  const message = err instanceof Error ? err.message : String(err);
  const match = HTTP_STATUS.exec(message);
  if (!match) return new Error('download_failed');
  const status = Number(match[1]);
  return Object.assign(new Error(`download_failed: HTTP ${status}`), { status });
}

const withSlash = (uri: string): string => (uri.endsWith('/') ? uri : `${uri}/`);

/** 합치기 임시 폴더용 실제 파일 시스템 어댑터. 앱 시작 정리(REEL-R12)는 이것만 쓴다(서버 client 불필요). */
export function createNativeFs(): MergeDeps['fs'] {
  return {
    cacheDir: withSlash(Paths.cache.uri),
    async makeDir(p) {
      new Directory(p).create({ intermediates: true, idempotent: true });
    },
    async deleteDir(p) {
      const dir = new Directory(p);
      if (dir.exists) dir.delete();
    },
  };
}

/** 합치기 실행기(`createMergeRunner`)에 넘길 실제 기기 의존성. 앱 화면 연결은 Task 9에서 한다. */
export function createNativeMergeDeps(opts: { client: SupabaseClient; getUserId(): string | null }): MergeDeps {
  const { client } = opts;
  // 합치기 하나당 하나. cancel()이 켜고, 첫 진행률 때 한 번 다시 보낸 뒤 끈다
  let cancelRequested = false;

  const myDayClips = async (dayKey: string) => {
    const { data, error } = await client.rpc('my_day_clips', { p_day: dayKey });
    if (error) throw listError();
    return z.array(dayClipSchema).parse(data ?? []);
  };

  const listClips = async (req: MergeRequest): Promise<MergeClip[]> => {
    if (req.kind === 'day') return (await myDayClips(req.dayKey)).map(toClip);
    // 내 하루 영상은 나간 그룹 것도 받을 수 있게 my_day_clips(본인 기록만)에서 고른다(MY-R5, 2026-11-25 결정)
    if (req.userId === opts.getUserId()) {
      return (await myDayClips(req.dayKey)).filter((r) => r.challenge_id === req.challengeId).map(toClip);
    }
    const { data, error } = await client.rpc('day_reel', {
      p_challenge_id: req.challengeId,
      p_user_id: req.userId,
      p_day_key: req.dayKey,
    });
    if (error) throw listError();
    return z
      .array(reelClipSchema)
      .parse(data ?? [])
      .map(toClip);
  };

  return {
    listClips,

    signUrls: (paths) => createSignedUrlMap(client, BUCKET, paths, SIGNED_URL_SECONDS),

    async download(url, destUri, signal) {
      try {
        await File.downloadFileAsync(url, new File(destUri), { idempotent: true, signal });
      } catch (err) {
        throw downloadError(err, signal.aborted);
      }
    },

    merger: {
      async merge(uris, mergeOpts, onProgress) {
        cancelRequested = false;
        // 시작하기 전에 구독해야 첫 진행률을 놓치지 않는다
        const sub = ClipMerger.addProgressListener((e) => {
          // 합치기가 시작되기 전에 온 취소는 네이티브에서 사라질 수 있다. 첫 진행률 때 한 번 더 보낸다.
          if (cancelRequested) {
            cancelRequested = false;
            ClipMerger.cancel();
          }
          onProgress(e.progress);
        });
        try {
          return await ClipMerger.merge(uris, mergeOpts);
        } finally {
          sub.remove();
        }
      },
      cancel: () => {
        cancelRequested = true;
        ClipMerger.cancel();
      },
    },

    media: {
      async requestSavePermission() {
        // 쓰기 전용(사진 추가)만 요청한다. 영상만(REEL-R6)
        const res = await requestPermissionsAsync(true, ['video']);
        return res.granted || res.status === 'granted';
      },
      async save(uri) {
        await Asset.create(uri);
      },
    },

    share: (uri) => shareAsync(uri, { mimeType: 'video/mp4', UTI: 'public.mpeg-4' }),

    fs: createNativeFs(),

    newId: () => randomUUID(),
  };
}
