import { classifyMergeError, isHttp403 } from './classify-error';

it('REEL-R8: 네이티브 코드 E_NO_SPACE → no_space, E_MERGE_FAILED → merge_failed', () => {
  expect(classifyMergeError({ code: 'E_NO_SPACE', message: 'disk full' })).toBe('no_space');
  expect(classifyMergeError(Object.assign(new Error('x'), { code: 'E_MERGE_FAILED' }))).toBe('merge_failed');
});

it('REEL-R8: 내려받기 오류(E_DOWNLOAD_FAILED, HTTP 403) → download_failed', () => {
  expect(classifyMergeError({ code: 'E_DOWNLOAD_FAILED' })).toBe('download_failed');
  expect(classifyMergeError({ status: 403 })).toBe('download_failed');
});

it('REEL-R8: 그 밖의 오류는 unknown', () => {
  expect(classifyMergeError(new Error('boom'))).toBe('unknown');
  expect(classifyMergeError({ code: 'E_OTHER' })).toBe('unknown');
  expect(classifyMergeError(null)).toBe('unknown');
  expect(classifyMergeError('E_NO_SPACE')).toBe('unknown');
});

it('REEL-R13: isHttp403은 status가 숫자 403인 객체만 true', () => {
  expect(isHttp403({ status: 403 })).toBe(true);
  expect(isHttp403(Object.assign(new Error('Forbidden'), { status: 403 }))).toBe(true);
  expect(isHttp403({ status: 404 })).toBe(false);
  expect(isHttp403({ status: '403' })).toBe(false);
  expect(isHttp403(new Error('HTTP 403'))).toBe(false);
  expect(isHttp403(null)).toBe(false);
  expect(isHttp403(403)).toBe(false);
});
