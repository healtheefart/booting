// 날짜 상세(MY-R4)와 날짜 전체 합치기 가능 여부(MY-R5).
import { hasReelEntry } from '@/src/features/reel';

import type { MyDayClipRow } from './types';

export type DayChallengeGroup = {
  challengeId: string;
  title: string;
  icon: string | null;
  groupName: string;
  records: MyDayClipRow[];
  showReel: boolean;
};

/** 챌린지별로 묶는다. 묶음 순서와 묶음 안 기록 순서는 촬영 시각 오름차순. 제목은 내 제목 우선. */
export function groupDayClips(rows: MyDayClipRow[]): DayChallengeGroup[] {
  const sorted = [...rows].sort((a, b) => Date.parse(a.captured_at) - Date.parse(b.captured_at));
  const groups = new Map<string, DayChallengeGroup>();
  for (const row of sorted) {
    let g = groups.get(row.challenge_id);
    if (!g) {
      g = {
        challengeId: row.challenge_id,
        title: row.custom_title ?? row.title,
        icon: row.icon,
        groupName: row.group_name,
        records: [],
        showReel: false,
      };
      groups.set(row.challenge_id, g);
    }
    g.records.push(row);
  }
  return [...groups.values()].map((g) => ({ ...g, showReel: hasReelEntry(g.records.length) }));
}

/** 보관 기간이 지나지 않은 클립이 하나라도 있으면 합칠 수 있다. */
export function canMergeDay(rows: MyDayClipRow[]): boolean {
  return rows.some((r) => !r.video_expired);
}
