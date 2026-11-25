export const mergeRootDir = (cacheDir: string): string => `${cacheDir}merge/`;

export const mergeTempDir = (cacheDir: string, jobId: string): string => `${cacheDir}merge/${jobId}/`;

// 앱 시작 때 지난 실행의 임시 파일을 모두 지운다(REEL-R12). 폴더가 없어도 오류가 나지 않아야 한다.
export async function cleanupStaleMergeDirs(fs: {
  cacheDir: string;
  deleteDir(p: string): Promise<void>;
}): Promise<void> {
  await fs.deleteDir(mergeRootDir(fs.cacheDir));
}
