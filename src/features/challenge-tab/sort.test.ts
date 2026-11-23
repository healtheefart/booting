import { filterCards, sortCards } from './sort';
import { cardRow } from './test-row';

const today = '2026-11-23';
const ids = (rows: { challenge_id: string }[]) => rows.map((r) => r.challenge_id);

describe('sortCards', () => {
  it('CTAB-R6: 미기록 인증·누적 → 기록한 것과 예산형 → 시작 전, 묶음 안 종료일 순', () => {
    const rows = [
      cardRow({ challenge_id: 'future', start_date: '2026-11-25', end_date: '2026-11-30' }),
      cardRow({ challenge_id: 'budget', type: 'budget', end_date: '2026-11-28' }),
      cardRow({ challenge_id: 'proof-done', today_count: 1, end_date: '2026-11-27' }),
      cardRow({ challenge_id: 'acc-todo-late', type: 'accumulate', end_date: '2026-12-31' }),
      cardRow({ challenge_id: 'proof-todo-soon', end_date: '2026-11-24' }),
      cardRow({ challenge_id: 'future-soon', start_date: '2026-11-24', end_date: '2026-11-26' }),
    ];
    expect(ids(sortCards(rows, today))).toEqual([
      'proof-todo-soon',
      'acc-todo-late',
      'proof-done',
      'budget',
      'future-soon',
      'future',
    ]);
  });

  it('CTAB-R6: 예산형은 오늘 기록 여부로 올라가지 않음', () => {
    const rows = [
      cardRow({ challenge_id: 'budget-none', type: 'budget', today_count: 0, end_date: '2026-11-25' }),
      cardRow({ challenge_id: 'proof-done', today_count: 2, end_date: '2026-11-24' }),
      cardRow({ challenge_id: 'proof-todo', end_date: '2026-12-31' }),
    ];
    expect(ids(sortCards(rows, today))).toEqual(['proof-todo', 'proof-done', 'budget-none']);
  });

  it('CTAB-R6: 시작일이 오늘이면 시작 전이 아니다', () => {
    const rows = [cardRow({ challenge_id: 'b', today_count: 1 }), cardRow({ challenge_id: 'a', start_date: today })];
    expect(ids(sortCards(rows, today))).toEqual(['a', 'b']);
  });

  it('CTAB-R6: 원본 배열을 바꾸지 않는다', () => {
    const rows = [cardRow({ challenge_id: 'b', today_count: 1 }), cardRow({ challenge_id: 'a' })];
    sortCards(rows, today);
    expect(ids(rows)).toEqual(['b', 'a']);
  });
});

describe('filterCards', () => {
  const rows = [
    cardRow({ challenge_id: 'p' }),
    cardRow({ challenge_id: 'b', type: 'budget' }),
    cardRow({ challenge_id: 'a', type: 'accumulate' }),
  ];

  it('CTAB-R10: 전체는 모두, 형식을 고르면 그 형식만', () => {
    expect(ids(filterCards(rows, 'all'))).toEqual(['p', 'b', 'a']);
    expect(ids(filterCards(rows, 'proof'))).toEqual(['p']);
    expect(ids(filterCards(rows, 'budget'))).toEqual(['b']);
    expect(ids(filterCards(rows, 'accumulate'))).toEqual(['a']);
  });
});
