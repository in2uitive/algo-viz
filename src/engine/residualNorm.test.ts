import { describe, expect, it } from 'vitest';
import {
  RESIDUAL_SCENARIOS,
  generateResidualNormTrace,
  layerNorm,
} from './residualNorm';

describe('ResidualNorm invariants', () => {
  it('normalizes vectors to mean ~0 and std ~1, computes exact x + sublayer(x), and preserves stronger deep gradients', () => {
    const sc = RESIDUAL_SCENARIOS[0];
    const norm = layerNorm(sc.x);
    const mean = norm.values.reduce((a, b) => a + b, 0) / norm.values.length;
    const variance = norm.values.reduce((a, b) => a + (b - mean) ** 2, 0) / norm.values.length;
    expect(Math.abs(mean)).toBeLessThan(1e-5);
    expect(Math.abs(Math.sqrt(variance) - 1)).toBeLessThan(1e-4);

    const trace = generateResidualNormTrace(sc, true);
    const last = trace.steps[trace.steps.length - 1].state;
    sc.x.forEach((v, i) => {
      expect(last.output[i]).toBeCloseTo(v + sc.sublayer[i], 6);
    });

    const plainFinal = generateResidualNormTrace(sc, false).steps.at(-1)!.state;
    expect(last.gradNorms[last.gradNorms.length - 1]).toBeGreaterThan(
      plainFinal.gradNorms[plainFinal.gradNorms.length - 1] * 5,
    );
    expect(trace.steps[0].state.output).not.toBe(last.output);
  });
});

describe('ResidualNorm edge cases', () => {
  it('guards zero-variance constant vectors with eps=1e-5 without NaN or Infinity', () => {
    const res = layerNorm([4, 4, 4, 4]);
    expect(res.std).toBe(0);
    for (const v of res.values) {
      expect(Number.isFinite(v)).toBe(true);
      expect(v).toBeCloseTo(0, 6);
    }
  });
});
