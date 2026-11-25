import type { UploadJob } from '@/src/lib/upload-queue';

/**
 * 대기열에서 사라진 작업(서버에 올라가서 지워진 것)의 챌린지 id들. 중복 없이, 처음 나온 순서대로.
 * 서버가 거부한(rejected) 작업이 지워진 것은 올라간 것이 아니라서 뺀다.
 * 사용자가 멈춘(stalled) 기록을 지운 경우도 포함되는데, 그때는 다시 읽기만 한 번 더 할 뿐이다.
 */
export function finishedChallenges(prev: readonly UploadJob[], next: readonly UploadJob[]): string[] {
  const remaining = new Set(next.map((j) => j.id));
  const ids = prev.filter((j) => j.state !== 'rejected' && !remaining.has(j.id)).map((j) => j.challengeId);
  return [...new Set(ids)];
}
