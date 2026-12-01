import { QueryClient } from '@tanstack/react-query';

import { hideReportedInCache } from './hide-in-cache';

const pages = (...lists: { id: string }[][]) => ({ pages: lists, pageParams: lists.map((_, i) => i) });

function seeded() {
  const qc = new QueryClient();
  // 채팅 메시지(무한 스크롤 페이지), 댓글 목록, 하루 영상(record_id), 그 밖의 값
  qc.setQueryData(['chat', 'messages', 'g1'], pages([{ id: 'm2' }, { id: 'm1' }], [{ id: 'm0' }]));
  qc.setQueryData(['social', 'comments', 'record:r1'], [{ id: 'c1' }, { id: 'c2' }]);
  qc.setQueryData(['reel', 'r'], { clips: [{ record_id: 'r1' }, { record_id: 'r2' }], urls: { r1: 'u1' } });
  qc.setQueryData(['records', 'mine'], [{ id: 'r1' }, { id: 'r3' }]);
  qc.setQueryData(['other'], { id: 'm1', name: 'x' });
  qc.setQueryData(['count'], 3);
  return qc;
}

describe('hideReportedInCache', () => {
  it('SOC-R5: hideReportedInCache가 목록 캐시에서 대상 제거', () => {
    const qc = seeded();
    const untouched = qc.getQueryData(['social', 'comments', 'record:r1']);

    hideReportedInCache(qc, { type: 'message', id: 'm1' });
    expect(qc.getQueryData(['chat', 'messages', 'g1'])).toEqual(pages([{ id: 'm2' }], [{ id: 'm0' }]));
    // 무한 스크롤 커서(pageParams)는 같은 id를 가져도 빼지 않는다(페이지 수와 커서 수가 어긋나지 않게)
    qc.setQueryData(['chat', 'messages', 'g2'], {
      pages: [[{ id: 'm5' }], [{ id: 'm1' }, { id: 'm4' }]],
      pageParams: [null, { created_at: 't', id: 'm1' }],
    });
    hideReportedInCache(qc, { type: 'message', id: 'm1' });
    expect(qc.getQueryData(['chat', 'messages', 'g2'])).toEqual({
      pages: [[{ id: 'm5' }], [{ id: 'm4' }]],
      pageParams: [null, { created_at: 't', id: 'm1' }],
    });
    // 목록이 아닌 값(같은 id를 가진 단일 객체)과 대상이 없는 목록은 그대로 둔다(같은 참조)
    expect(qc.getQueryData(['other'])).toEqual({ id: 'm1', name: 'x' });
    expect(qc.getQueryData(['social', 'comments', 'record:r1'])).toBe(untouched);
    expect(qc.getQueryData(['count'])).toBe(3);

    hideReportedInCache(qc, { type: 'comment', id: 'c1' });
    expect(qc.getQueryData(['social', 'comments', 'record:r1'])).toEqual([{ id: 'c2' }]);

    // 기록은 id와 record_id(하루 영상 클립) 모두로 찾는다
    hideReportedInCache(qc, { type: 'record', id: 'r1' });
    expect(qc.getQueryData(['records', 'mine'])).toEqual([{ id: 'r3' }]);
    expect(qc.getQueryData(['reel', 'r'])).toEqual({ clips: [{ record_id: 'r2' }], urls: { r1: 'u1' } });
  });

  it('SOC-R5: 하루 영상 신고는 그날 클립 전부를 캐시에서 빼 하루 영상이 통째로 비어 보인다', () => {
    const qc = seeded();
    qc.setQueryData(['reel', 'c1', 'u2', '2026-11-23'], {
      clips: [{ record_id: 'r1' }, { record_id: 'r2' }],
      fields: [],
      urls: {},
    });
    hideReportedInCache(qc, { type: 'record', ids: ['r1', 'r2'] });
    expect(qc.getQueryData(['reel', 'c1', 'u2', '2026-11-23'])).toEqual({ clips: [], fields: [], urls: {} });
    expect(qc.getQueryData(['records', 'mine'])).toEqual([{ id: 'r3' }]);
    // 빈 목록이면 아무것도 바꾸지 않는다
    const before = qc.getQueryData(['records', 'mine']);
    hideReportedInCache(qc, { type: 'record', ids: [] });
    expect(qc.getQueryData(['records', 'mine'])).toBe(before);
  });

  it('SOC-R5: 사용자 신고는 캐시를 바꾸지 않는다(결정 #20)', () => {
    const qc = seeded();
    const before = qc
      .getQueryCache()
      .getAll()
      .map((q) => q.state.data);
    hideReportedInCache(qc, { type: 'user', id: 'm1' });
    expect(
      qc
        .getQueryCache()
        .getAll()
        .map((q) => q.state.data),
    ).toEqual(before);
  });
});
