import { create } from 'zustand';
import { mergeJobReducer } from './job-reducer';
import type { MergeEvent, MergeJob } from './types';

// 합치기 작업 상태. 화면을 떠나도 유지하고 앱이 종료되면 사라진다(영속화 없음).
type MergeJobState = {
  job: MergeJob | null;
  set: (job: MergeJob | null) => void;
  dispatch: (ev: MergeEvent) => void;
};

export const useMergeJobStore = create<MergeJobState>()((set) => ({
  job: null,
  set: (job) => set({ job }),
  dispatch: (ev) => set((s) => (s.job ? { job: mergeJobReducer(s.job, ev) } : s)),
}));
