import * as myRecords from './index';

// 공개 이름만 본다. 저장소·네이티브 모듈을 끌어오는 records는 가짜로 바꾼다.
jest.mock('@/src/features/records', () => ({ useOnRecordsUploaded: jest.fn() }));

it('MY: index.ts가 순수 로직, 읽기 훅, 화면 조각을 공개한다', () => {
  expect(Object.keys(myRecords).sort()).toEqual(
    [
      'DayDetail',
      'MonthCalendar',
      'RECORDS_PAGE_SIZE',
      'RecordListItem',
      'addMonths',
      'buildMonthGrid',
      'canMergeDay',
      'cellMarks',
      'calendarLayout',
      'listLayout',
      'serverStatus',
      'challengeInfoOf',
      'dayCellView',
      'dayFillLevel',
      'dayRecordView',
      'dayTitle',
      'listDayStrips',
      'listRowView',
      'monthFillLevels',
      'monthTitle',
      'startDayMerge',
      'useDayClips',
      'useInvalidateOnUploaded',
      'useMonthRecords',
      'usePrefetchAdjacentMonths',
      'useRecordsList',
      'weekRows',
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
