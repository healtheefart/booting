import { socialKeys } from './queryKeys';

it('SOC-R1: socialKeys는 targetKey를 담음', () => {
  const t = { type: 'record', recordId: 'r1' } as const;
  expect(socialKeys.reactions(t)).toEqual(['social', 'reactions', 'record:r1']);
  expect(socialKeys.comments(t)).toEqual(['social', 'comments', 'record:r1']);
});

it('SOC-R4: socialKeys.member는 챌린지와 사용자를 담음', () => {
  expect(socialKeys.member('c1', 'u1')).toEqual(['social', 'member', 'c1', 'u1']);
});

it('SOC-R10: 찌르기 대상 키는 챌린지별', () => {
  expect(socialKeys.nudgeTargets('c1')).toEqual(['social', 'nudge-targets', 'c1']);
});

it('SOC-R1: 메시지 묶음 키는 정렬된 id를 담고, 전체 무효화용 접두 키가 있음', () => {
  expect(socialKeys.messageBatch(['m1', 'm2'])).toEqual(['social', 'message-batch', 'm1,m2']);
  expect(socialKeys.messageBatchAll).toEqual(['social', 'message-batch']);
});
