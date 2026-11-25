import * as myRecords from './index';

it('MY: index.ts가 순수 로직을 공개한다', () => {
  expect(Object.keys(myRecords).sort()).toEqual(
    [
      'addMonths',
      'buildMonthGrid',
      'canMergeDay',
      'cellMarks',
      'groupDayClips',
      'initialView',
      'mergePendingIntoList',
      'mergePendingIntoMonth',
      'monthOf',
      'myRecordsKeys',
      'onDayPress',
      'parseExpiringPush',
      'pendingJobs',
      'skippedNotice',
      'strings',
    ].sort(),
  );
});
