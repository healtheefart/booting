// 내 기록 화면에 그릴 값(MY-R2~R4, R7). 화면은 이 값을 그리기만 한다.
import type { ChallengeCardRow } from '@/src/features/challenge-tab';
import type { ChallengeField } from '@/src/features/challenges';
import { formatOverlay } from '@/src/features/reel';
import { dayKeyOf } from '@/src/lib/day-key';
import { roomNameOf } from '@/src/lib/room-name';

import { buildMonthGrid, cellMarks, type CalendarCell, type CellMark } from './calendar';
import type { ListItem, MonthCells } from './pending';
import { strings } from './strings';
import type { ChallengeInfo, MyDayClipRow, MyRecordField } from './types';

const num = (s: string | undefined): number => Number(s ?? '0');

/** '2026-11' → '2026년 11월' */
export function monthTitle(month: string): string {
  const [y = '', m = ''] = month.split('-');
  return `${num(y)}년 ${num(m)}월`;
}

/** '2026-11-05' → '11월 5일' */
export function dayTitle(dayKey: string): string {
  const [, m = '', d = ''] = dayKey.split('-');
  return `${num(m)}월 ${num(d)}일`;
}

/** 월 그리드(주마다 7칸) */
export function weekRows(month: string): CalendarCell[][] {
  return buildMonthGrid(month);
}

// RPC가 주는 입력 항목은 오버레이 문구에 필요한 값만 있다(options·required는 쓰지 않는다).
const asFields = (fields: MyRecordField[]): ChallengeField[] =>
  fields.map((f) => ({ ...f, options: null, required: false }));

export type ListRowView = {
  key: string;
  title: string;
  groupName: string;
  dateLabel: string;
  /** "08:12 · ₩4,500 · 커피" */
  line: string;
  thumbUrl: string | null;
  uploading: boolean;
  a11y: string;
  /** 길게 눌러 지울 수 있는 기록(REC-R12). 올리는 중인 행은 아직 서버에 없어서 null */
  deleteTarget: { recordId: string; challengeId: string } | null;
};

/**
 * 목록 한 행. 서버 행은 내 제목 우선, 올리는 중인 행은 촬영 시각만 보여 준다.
 * `roomTitles`: 방 id → 이름(1대1 방은 group_name이 null, GRP-R24).
 */
export function listRowView(
  item: ListItem,
  urls: Record<string, string>,
  roomTitles?: Readonly<Record<string, string>>,
): ListRowView {
  if (item.kind === 'pending') {
    const line = formatOverlay({ captured_at: item.job.capturedAt, values: {} }, []);
    const dateLabel = dayTitle(dayKeyOf(new Date(item.job.capturedAt)));
    return {
      key: `pending-${item.job.id}`,
      title: item.title,
      groupName: item.groupName,
      dateLabel,
      line,
      thumbUrl: null,
      uploading: true,
      a11y: `${item.title}, ${item.groupName}, ${dateLabel} ${line}, ${strings.uploading}`,
      deleteTarget: null,
    };
  }
  const r = item.row;
  const title = r.custom_title ?? r.title;
  const groupName = roomNameOf(r.group_id, r.group_name, roomTitles);
  const line = formatOverlay(r, asFields(r.fields));
  const dateLabel = dayTitle(r.day_key);
  return {
    key: r.record_id,
    title,
    groupName,
    dateLabel,
    line,
    thumbUrl: r.thumb_path ? (urls[r.thumb_path] ?? null) : null,
    uploading: false,
    a11y: `${title}, ${groupName}, ${dateLabel} ${line}`,
    deleteTarget: { recordId: r.record_id, challengeId: r.challenge_id },
  };
}

/** 목록 썸네일 띠 한 칸. url이 없으면 화면은 빈 칸 모양으로 그린다. */
export type StripThumb = { key: string; url: string | null; uploading: boolean };

export type DayStripView = { key: string; title: string; thumbs: StripThumb[]; moreLabel: string | null };

/** 썸네일 띠에 보이는 클립 수. 나머지는 "+N"으로 줄인다. */
export const STRIP_MAX = 6;

const itemDayKey = (item: ListItem): string =>
  item.kind === 'pending' ? dayKeyOf(new Date(item.job.capturedAt)) : item.row.day_key;

/**
 * 목록 행마다 위에 그릴 그날 클립 썸네일 띠(디자인 중심 1). 같은 날이 이어지는 첫 행에만 띠가 있고 나머지는 null.
 * 이미 받은 목록 행과 서명 URL(`urls`)로만 그린다(새 조회 없음). 올리는 중인 기록은 아직 썸네일이 없다.
 */
export function listDayStrips(items: ListItem[], urls: Record<string, string>): (DayStripView | null)[] {
  const out: (DayStripView | null)[] = [];
  let i = 0;
  while (i < items.length) {
    const dayKey = itemDayKey(items[i] as ListItem);
    let j = i;
    while (j < items.length && itemDayKey(items[j] as ListItem) === dayKey) j++;
    const group = items.slice(i, j).map((item): StripThumb => {
      const v = listRowView(item, urls);
      return { key: v.key, url: v.thumbUrl, uploading: v.uploading };
    });
    const more = group.length - STRIP_MAX;
    out.push({
      key: `strip-${dayKey}`,
      title: dayTitle(dayKey),
      thumbs: group.slice(0, STRIP_MAX),
      moreLabel: more > 0 ? strings.moreMarks(more) : null,
    });
    for (let k = i + 1; k < j; k++) out.push(null);
    i = j;
  }
  return out;
}

export type DayCellView = {
  dayKey: string;
  dayNumber: string;
  marks: CellMark[];
  moreLabel: string | null;
  hasRecords: boolean;
  pending: boolean;
  isToday: boolean;
  selected: boolean;
  a11y: string;
};

/** 캘린더 칸. 표시는 최대 3개, 나머지는 "+N"(MY-R3). 올리는 중인 기록이 있으면 pending(MY-R7). */
export function dayCellView(
  dayKey: string,
  cell: MonthCells[string] | undefined,
  today: string,
  selectedDay: string | null,
): DayCellView {
  const items = cell?.items ?? [];
  const { marks, more } = cellMarks(items);
  const pending = items.some((it) => it.pending);
  const title = dayTitle(dayKey);
  const recordCount = items.reduce((sum, it) => sum + it.count, 0);
  const parts = [title, recordCount > 0 ? strings.recordCount(recordCount) : strings.noRecords];
  if (pending) parts.push(strings.uploading);
  return {
    dayKey,
    dayNumber: String(num(dayKey.slice(8))),
    marks,
    moreLabel: more > 0 ? strings.moreMarks(more) : null,
    hasRecords: items.length > 0,
    pending,
    isToday: dayKey === today,
    selected: dayKey === selectedDay,
    a11y: parts.join(', '),
  };
}

export type DayRecordView = { key: string; line: string; thumbUrl: string | null; note: string | null };

/** 날짜 상세의 기록 한 줄(MY-R4). 보관 기간이 지났으면 안내를 붙인다. */
export function dayRecordView(r: MyDayClipRow, urls: Record<string, string>): DayRecordView {
  return {
    key: r.record_id,
    line: formatOverlay(r, asFields(r.fields)),
    thumbUrl: r.thumb_path ? (urls[r.thumb_path] ?? null) : null,
    note: r.video_expired ? strings.expiredClip : null,
  };
}

/** 내 챌린지 카드 → 챌린지 id별 제목·아이콘·그룹 이름(올리는 중 기록에 제목을 붙일 때 쓴다). 1대1 방 이름은 `roomTitles`로 채운다 */
export function challengeInfoOf(
  cards: ChallengeCardRow[] | undefined,
  roomTitles?: Readonly<Record<string, string>>,
): ChallengeInfo {
  const info: ChallengeInfo = {};
  for (const c of cards ?? []) {
    info[c.challenge_id] = {
      title: c.title,
      custom_title: c.custom_title,
      icon: c.icon,
      group_name: roomNameOf(c.group_id, c.group_name, roomTitles),
    };
  }
  return info;
}
