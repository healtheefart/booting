import { useCallback, useEffect, useState } from 'react';
import { Linking } from 'react-native';

import { runBarAction } from './bar-actions';
import { barView, type BarButtonId, type BarView } from './bar-view';
import { getMergeRunner } from './runner-instance';
import { useMergeJobStore } from './store';

/**
 * 전역 합치기 바의 상태와 버튼 동작(MY-R6). 앱 루트에 한 번 둔 MergeProgressBar가 쓴다.
 * 끝났다는 안내는 정해진 시간 뒤에 스스로 닫는다(토스트 라이브러리 없이 바 자리에서 알린다).
 */
export function useMergeBar(): { view: BarView | null; onPress: (id: BarButtonId) => Promise<void> } {
  const job = useMergeJobStore((s) => s.job);
  // 준비된 영상을 저장하려다 권한이 거절된 작업 id(REEL-R6)
  const [deniedJobId, setDeniedJobId] = useState<string | null>(null);
  const view = barView(job, job !== null && job.id === deniedJobId);
  const dismissMs = view?.autoDismissMs ?? null;

  useEffect(() => {
    if (dismissMs === null) return;
    const timer = setTimeout(() => void getMergeRunner().dismiss(), dismissMs);
    return () => clearTimeout(timer);
  }, [job?.id, job?.status, dismissMs]);

  const onPress = useCallback(
    async (id: BarButtonId) => {
      const { saveDenied } = await runBarAction(id, getMergeRunner(), () => Linking.openSettings());
      setDeniedJobId(saveDenied ? (job?.id ?? null) : null);
    },
    [job?.id],
  );
  return { view, onPress };
}
