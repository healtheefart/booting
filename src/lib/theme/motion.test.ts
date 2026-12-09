import { motion, motionDuration } from './motion';

describe('motion', () => {
  it('M10: 동작 줄이기면 motionDuration은 0, 아니면 그대로', () => {
    expect(motionDuration(motion.pressMs, true)).toBe(0);
    expect(motionDuration(motion.pressMs, false)).toBe(motion.pressMs);
    expect(motionDuration(motion.appearMs, false)).toBe(300);
  });

  it('M10: motion 간격 값은 0보다 큼', () => {
    for (const key of ['pressMs', 'springMs', 'appearMs', 'staggerMs', 'appearOffset'] as const) {
      expect(motion[key]).toBeGreaterThan(0);
    }
    expect(motion.pressScale).toBeGreaterThan(0);
    expect(motion.pressScale).toBeLessThan(1);
    expect(motion.overshoot).toHaveLength(4);
  });
});
