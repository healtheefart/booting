import { myRecordsKeys } from './queryKeys';

describe('myRecordsKeys', () => {
  it('쿼리 키는 모두 all로 시작한다(기록 INSERT 성공 시 all 무효화)', () => {
    expect(myRecordsKeys.all).toEqual(['my-records']);
    expect(myRecordsKeys.page).toEqual(['my-records', 'page']);
    expect(myRecordsKeys.month('2026-11')).toEqual(['my-records', 'month', '2026-11']);
    expect(myRecordsKeys.day('2026-11-20')).toEqual(['my-records', 'day', '2026-11-20']);
  });
});
