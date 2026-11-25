import { cleanupStaleMergeDirs, mergeRootDir, mergeTempDir } from './temp';

it('REEL-R12: 앱 시작 정리는 merge 폴더 전체를 지움', async () => {
  const deleteDir = jest.fn().mockResolvedValue(undefined);
  await cleanupStaleMergeDirs({ cacheDir: 'file:///cache/', deleteDir });
  expect(deleteDir).toHaveBeenCalledTimes(1);
  expect(deleteDir).toHaveBeenCalledWith('file:///cache/merge/');
});

it('REEL-R12: 작업별 임시 폴더는 merge 폴더 아래', () => {
  expect(mergeRootDir('file:///cache/')).toBe('file:///cache/merge/');
  expect(mergeTempDir('file:///cache/', 'j1')).toBe('file:///cache/merge/j1/');
});
