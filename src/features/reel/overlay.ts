import { formatNumber, type ChallengeField } from '@/src/features/challenges';

// 하루 영상 오버레이 문구(REEL-R4). 예: "08:12 · ₩4,500 · 커피"
// 촬영 시각(KST HH:mm) 뒤에 입력값을 sort_order 순서로 놓는다. 단위가 `원`이면 ₩를 앞에 붙인다.

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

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

export function formatOverlay(
  clip: { captured_at: string; values: Record<string, unknown> },
  fields: ChallengeField[],
): string {
  const parts = [...fields]
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((f) => formatValue(f, clip.values[f.key]))
    .filter((p): p is string => p !== null);
  return [kstTime(clip.captured_at), ...parts].join(' · ');
}
