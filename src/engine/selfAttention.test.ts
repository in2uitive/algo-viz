import { describe, expect, it } from 'vitest';
import {
  ATTENTION_SCENARIOS,
  generateSelfAttentionTrace,
  rowSoftmax,
} from './selfAttention';

describe('Self-Attention invariants', () => {
  it('computes Q/K/V, scaled scores, softmax weights summing to 1, and weighted V sum with immutable snapshots', () => {
    const sc = ATTENTION_SCENARIOS[0];
    const trace = generateSelfAttentionTrace(sc, false);
    const finalState = trace.steps[trace.steps.length - 1].state;
    const n = sc.tokens.length;

    expect(finalState.q).toHaveLength(n);
    expect(finalState.k).toHaveLength(n);
    expect(finalState.v).toHaveLength(n);
    expect(finalState.weights).toHaveLength(n);
    expect(finalState.output).toHaveLength(n);

    for (let i = 0; i < n; i += 1) {
      const sum = finalState.weights[i].reduce((a, b) => a + b, 0);
      expect(sum).toBeCloseTo(1, 6);
      for (let d = 0; d < finalState.v[0].length; d += 1) {
        const expected = finalState.weights[i].reduce((acc, w, j) => acc + w * finalState.v[j][d], 0);
        expect(finalState.output[i][d]).toBeCloseTo(expected, 5);
      }
    }
    expect(trace.steps[0].state.weights).not.toBe(finalState.weights);
  });
});

describe('Self-Attention edge cases', () => {
  it('zeroes future positions cleanly under causal mask without NaN and assigns 1.0 to token 0', () => {
    const sc = ATTENTION_SCENARIOS[0];
    const trace = generateSelfAttentionTrace(sc, true);
    const finalState = trace.steps[trace.steps.length - 1].state;
    const n = sc.tokens.length;

    expect(finalState.weights[0][0]).toBeCloseTo(1, 6);
    for (let i = 0; i < n; i += 1) {
      for (let j = 0; j < n; j += 1) {
        expect(Number.isNaN(finalState.weights[i][j])).toBe(false);
        if (j > i) expect(finalState.weights[i][j]).toBe(0);
      }
    }

    const single = rowSoftmax([2.5, -Infinity, -Infinity]);
    expect(single).toEqual([1, 0, 0]);
  });
});
