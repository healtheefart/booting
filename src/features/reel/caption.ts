import { formatNumber, type ChallengeField } from '@/src/features/challenges';

// 글자판 모델(REEL-R4, REC-R4·R18): 가운데 큰 촬영 시각(KST HH:mm), 그 아래 메모, 맨 아래 입력값 한 줄.
// 미리보기·하루 영상·합칠 때 새김이 같은 값을 쓴다. 입력값은 sort_order 순서로 놓고, 단위가 `원`이면 ₩를 앞에 붙인다.
// 개인 제목·사람 이름은 받지 않는다: clip에서 captured_at·values·memo만 읽는다(보안 검토, 그룹에 공유되는 mp4에 남지 않게).

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
/** 하루 영상 클립 비율(가로 1280×720) */
const VIDEO_ASPECT = 16 / 9;

export type CaptionParts = {
  time: string;
  memo: string | null;
  valuesLine: string | null;
  topText: string | null;
};

type CaptionClip = { captured_at: string; values: Record<string, unknown>; memo?: string | null };

function kstTime(iso: string): string {
  return new Date(Date.parse(iso) + KST_OFFSET_MS).toISOString().slice(11, 16);
}

function formatValue(f: ChallengeField, v: unknown): string | null {
  if (v === null || v === undefined || v === '') return null;
  switch (f.kind) {
    case 'number': {
      const n = typeof v === 'number' ? v : Number(v);
      if (!Number.isFinite(n)) return null;
      if (f.unit === '원') return `₩${formatNumber(n)}`;
      return f.unit ? `${formatNumber(n)} ${f.unit}` : formatNumber(n);
    }
    case 'boolean':
      return typeof v === 'boolean' ? `${f.label} ${v ? '예' : '아니오'}` : null;
    case 'text':
    case 'select':
      return typeof v === 'string' ? v : null;
  }
}

const trimmedOrNull = (s: string | null | undefined): string | null => {
  const t = s?.trim() ?? '';
  return t === '' ? null : t;
};

export function captionParts(clip: CaptionClip, fields: ChallengeField[], topText?: string | null): CaptionParts {
  const values = [...fields]
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((f) => formatValue(f, clip.values[f.key]))
    .filter((p): p is string => p !== null);
  return {
    time: kstTime(clip.captured_at),
    memo: trimmedOrNull(clip.memo),
    valuesLine: values.length > 0 ? values.join(' · ') : null,
    topText: trimmedOrNull(topText),
  };
}

/** 한 줄 문구(내 기록 목록 줄, 하루 영상 접근성 레이블). 예: "08:12 · ₩4,500 · 커피" */
export function formatOverlay(clip: CaptionClip, fields: ChallengeField[]): string {
  const { time, valuesLine } = captionParts(clip, fields);
  return valuesLine === null ? time : [time, valuesLine].join(' · ');
}

/** 16:9 영상이 contentFit contain으로 width×height 칸에 들어갈 때의 영상 사각형(가운데 정렬). */
export function fitRect(width: number, height: number): { x: number; y: number; width: number; height: number } {
  if (width <= 0 || height <= 0) return { x: 0, y: 0, width: 0, height: 0 };
  if (width / height > VIDEO_ASPECT) {
    const w = height * VIDEO_ASPECT;
    return { x: (width - w) / 2, y: 0, width: w, height };
  }
  const h = width / VIDEO_ASPECT;
  return { x: 0, y: (height - h) / 2, width, height: h };
}
