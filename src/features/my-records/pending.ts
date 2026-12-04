// 올리는 중인 기록을 목록·캘린더에 합친다(MY-R7, REC-R14).
import { displayTitle } from '@/src/features/challenges';
import { dayKeyOf } from '@/src/lib/day-key';
import type { UploadJob } from '@/src/lib/upload-queue';

import { monthOf } from './calendar';
import type { ChallengeInfo, MyMonthRow, MyRecordRow } from './types';

export type ListItem =
  { kind: 'server'; row: MyRecordRow } | { kind: 'pending'; job: UploadJob; title: string; groupName: string };

/** `count`: 그날 그 챌린지 기록 수. 서버 행이 있으면 서버 수(`record_count`), 없으면 올리는 중 작업 수 */
export type MonthCellItem = { challengeId: string; icon: string | null; pending: boolean; count: number };

export type MonthCells = Record<string, { items: MonthCellItem[] }>;

/**
 * "올리는 중"으로 보여 줄 작업. 현재 로그인한 사용자 것만 넣고(같은 폰의 다른 사용자 작업이 섞이지 않게),
 * 영구 실패(rejected)는 뺀다.
 */
export function pendingJobs(jobs: UploadJob[], userId: string): UploadJob[] {
  return jobs.filter(
    (j) => j.userId === userId && (j.state === 'pending' || j.state === 'uploading' || j.state === 'stalled'),
  );
}

/**
 * 목록: 올리는 중인 기록을 촬영 시각 최신순으로 맨 위에 두고 서버 행을 잇는다.
 * 서버에 같은 id가 이미 있으면 그 작업은 뺀다. 챌린지 정보가 없는 작업도 뺀다(제목을 보여 줄 수 없음).
 */
export function mergePendingIntoList(
  rows: MyRecordRow[],
  jobs: UploadJob[],
  info: ChallengeInfo,
  userId: string,
): ListItem[] {
  const serverIds = new Set(rows.map((r) => r.record_id));
  const pending: ListItem[] = pendingJobs(jobs, userId)
    .filter((j) => !serverIds.has(j.id) && info[j.challengeId] !== undefined)
    .sort((a, b) => Date.parse(b.capturedAt) - Date.parse(a.capturedAt))
    .map((job) => {
      const c = info[job.challengeId] as ChallengeInfo[string];
      return {
        kind: 'pending',
        job,
        title: displayTitle({ title: c.title }, { custom_title: c.custom_title }),
        groupName: c.group_name,
      };
    });
  return [...pending, ...rows.map((row): ListItem => ({ kind: 'server', row }))];
}

/**
 * 캘린더: 날짜별 챌린지 표시. 작업의 날짜는 `dayKeyOf(capturedAt)`이고 그 달 작업만 넣는다.
 * 같은 날 같은 챌린지가 이미 있으면 칸을 늘리지 않고 pending만 true로 한다.
 * 서버 행이 있는 챌린지의 count는 서버 수만 쓴다(올라간 뒤 새로고침 전에 두 번 세지 않게, 채움 단계와 같은 기준).
 */
export function mergePendingIntoMonth(
  rows: MyMonthRow[],
  jobs: UploadJob[],
  info: ChallengeInfo,
  month: string,
  userId: string,
): MonthCells {
  const cells: MonthCells = {};
  const itemsOf = (dayKey: string): MonthCellItem[] => {
    const cell = cells[dayKey] ?? { items: [] };
    cells[dayKey] = cell;
    return cell.items;
  };

  for (const r of rows) {
    const items = itemsOf(r.day_key);
    const count = Math.max(0, r.record_count);
    const existing = items.find((it) => it.challengeId === r.challenge_id);
    if (existing) existing.count += count;
    else items.push({ challengeId: r.challenge_id, icon: r.icon, pending: false, count });
  }

  const pendingOnly = new Set<MonthCellItem>();
  for (const job of pendingJobs(jobs, userId)) {
    const dayKey = dayKeyOf(new Date(job.capturedAt));
    if (monthOf(dayKey) !== month) continue;
    const existing = cells[dayKey]?.items.find((it) => it.challengeId === job.challengeId);
    if (existing) {
      existing.pending = true;
      if (pendingOnly.has(existing)) existing.count += 1;
      continue;
    }
    const c = info[job.challengeId];
    if (!c) continue;
    const item: MonthCellItem = { challengeId: job.challengeId, icon: c.icon, pending: true, count: 1 };
    pendingOnly.add(item);
    itemsOf(dayKey).push(item);
  }
  return cells;
}
