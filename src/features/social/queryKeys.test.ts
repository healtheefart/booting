import { socialKeys } from './queryKeys';

it('SOC-R1: socialKeys는 targetKey를 담음', () => {
  const t = { type: 'record', recordId: 'r1' } as const;
  expect(socialKeys.reactions(t)).toEqual(['social', 'reactions', 'record:r1']);
  expect(socialKeys.comments(t)).toEqual(['social', 'comments', 'record:r1']);
});
