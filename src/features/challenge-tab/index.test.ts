import * as tab from './index';

it('CTAB: index.ts가 순수 로직을 공개한다', () => {
  expect(Object.keys(tab).sort()).toEqual(
    ['emptyMessage', 'filterCards', 'recordButtonState', 'sortCards', 'startLabel', 'todayLabel'].sort(),
  );
});
