import { addDays } from '@/src/lib/day-key';

import { formatNumber } from '../progress-label';
import { challengeStrings, typeNames } from '../strings';
import type { Draft } from './draft';

// 마법사 5단계(확인)에 보여 줄 요약. 화면은 이 줄들을 그대로 그린다.
const s = challengeStrings.wizard;

export const monthDay = (dayKey: string): string => {
  const [, m = '', d = ''] = dayKey.split('-');
  return `${Number(m)}/${Number(d)}`;
};

export function limitLabel(d: Pick<Draft, 'limitMode' | 'limitValue'>): string {
  const n = Number(d.limitValue);
  if (d.limitMode === 'per_day') return s.limit.perDay(n);
  if (d.limitMode === 'interval') return s.limit.interval(n);
  return s.limit.none;
}

function goalLabel(d: Draft): string {
  const n = Number(d.goal.trim());
  if (d.goal.trim() === '' || !Number.isFinite(n) || d.type === null) return s.summary.empty;
  if (d.type === 'proof') return s.goalProof(formatNumber(n));
  if (d.type === 'budget') return s.goalBudget(`₩${formatNumber(n)}`);
  const unit = d.fields.find((f) => f.key === d.metricKey)?.unit.trim();
  return unit ? `${formatNumber(n)} ${unit}` : formatNumber(n);
}

/** `icon`은 값에 들어 있는 아이콘 이모지(화면이 이모지 글꼴을 따로 줄 수 있게 알려 준다) */
export function summaryLines(d: Draft, today: string): { label: string; value: string; icon?: string }[] {
  const start = addDays(today, d.startOffset);
  const end = addDays(start, d.days - 1);
  const names = d.fields.map((f, i) => f.label.trim() || s.fieldBlank(i + 1));
  return [
    { label: s.summary.type, value: d.type === null ? s.summary.empty : typeNames[d.type] },
    {
      label: s.summary.title,
      value: d.icon ? `${d.icon} ${d.title.trim()}` : d.title.trim(),
      ...(d.icon ? { icon: d.icon } : {}),
    },
    { label: s.summary.period, value: s.period(monthDay(start), monthDay(end), d.days) },
    { label: s.summary.goal, value: goalLabel(d) },
    { label: s.summary.fields, value: names.length === 0 ? s.summary.none : names.join(', ') },
    { label: s.summary.limit, value: limitLabel(d) },
    { label: s.summary.ranking, value: d.ranking ? s.summary.on : s.summary.off },
  ];
}
