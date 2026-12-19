import { describe, expect, it } from 'vitest';
import {
  SOFTMAX_SCENARIOS,
  generateSoftmaxSamplingTrace,
  sampleFromProbs,
} from './softmaxSampling';

describe('SoftmaxSampling invariants', () => {
  it('scales logits by temperature, applies top-k and top-p masking, and sums probabilities to 1', () => {
    const sc = SOFTMAX_SCENARIOS[0];
    const trace = generateSoftmaxSamplingTrace(sc, 1.0, 4, 0.9, 0.25);
    const last = trace.steps[trace.steps.length - 1].state;
    const sum = last.finalProbs.reduce((a, b) => a + b, 0);
    expect(Math.abs(sum - 1)).toBeLessThan(1e-5);

    const keptCount = last.keptMask.filter(Boolean).length;
    expect(keptCount).toBeLessThanOrEqual(4);
    expect(keptCount).toBeGreaterThanOrEqual(1);
    expect(last.sampledToken).not.toBeNull();
    expect(trace.steps[0].state.finalProbs).not.toBe(last.finalProbs);
  });
});

describe('SoftmaxSampling edge cases', () => {
  it('handles low temperature without overflow/NaN and always keeps top-1 under tight top-p', () => {
    const sc = SOFTMAX_SCENARIOS[0];
    const cold = generateSoftmaxSamplingTrace(sc, 0.1, 8, 0.1, 0.5).steps.at(-1)!.state;
    const topIdx = sc.candidates.reduce(
      (best, c, i) => (c.logit > sc.candidates[best].logit ? i : best),
      0,
    );

    expect(cold.keptMask[topIdx]).toBe(true);
    expect(cold.finalProbs[topIdx]).toBeGreaterThan(0.99);
    for (const p of cold.finalProbs) {
      expect(Number.isFinite(p)).toBe(true);
    }

    const picked = sampleFromProbs(cold.tokens, cold.finalProbs, 0.01);
    expect(picked).toBe(sc.candidates[topIdx].token);
  });
});
