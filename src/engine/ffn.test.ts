import { describe, expect, it } from 'vitest';
import { FFN_SCENARIOS, gelu, generateFfnTrace, relu } from './ffn';

describe('FFN invariants', () => {
  it('computes Linear(d -> 4d), ReLU/GELU activation, and Linear(4d -> d) with finite values and immutable snapshots', () => {
    const sc = FFN_SCENARIOS[0];
    for (const act of ['relu', 'gelu'] as const) {
      const trace = generateFfnTrace(sc, act);
      const last = trace.steps[trace.steps.length - 1].state;

      expect(last.input).toHaveLength(sc.x.length);
      expect(last.hiddenPre).toHaveLength(sc.w1.length);
      expect(last.hiddenAct).toHaveLength(sc.w1.length);
      expect(last.output).toHaveLength(sc.w2.length);

      last.hiddenAct.forEach((h, i) => {
        const expected = act === 'relu' ? relu(last.hiddenPre[i]) : gelu(last.hiddenPre[i]);
        expect(h).toBeCloseTo(expected, 5);
        expect(Number.isFinite(h)).toBe(true);
      });
      last.output.forEach((y, i) => {
        const expected = sc.w2[i].reduce((sum, w, k) => sum + w * last.hiddenAct[k], sc.b2[i]);
        expect(y).toBeCloseTo(expected, 5);
        expect(Number.isFinite(y)).toBe(true);
      });
      expect(trace.steps[0].state.hiddenAct).not.toBe(last.hiddenAct);
    }
  });
});

describe('FFN edge cases', () => {
  it('ReLU strictly zeroes negatives while GELU preserves smooth small negative values', () => {
    expect(relu(-1.5)).toBe(0);
    expect(relu(0)).toBe(0);
    expect(gelu(-0.8)).toBeLessThan(0);
    expect(gelu(-0.8)).toBeGreaterThan(-0.2);
    expect(Math.abs(gelu(-6))).toBeLessThan(1e-5);

    const reluTrace = generateFfnTrace(FFN_SCENARIOS[0], 'relu');
    const reluFinal = reluTrace.steps[reluTrace.steps.length - 1].state;
    const negIndices = reluFinal.hiddenPre.map((v, i) => (v < 0 ? i : -1)).filter((i) => i >= 0);
    expect(negIndices.length).toBeGreaterThan(0);
    negIndices.forEach((i) => expect(reluFinal.hiddenAct[i]).toBe(0));

    const geluFinal = generateFfnTrace(FFN_SCENARIOS[0], 'gelu').steps.at(-1)!.state;
    expect(geluFinal.hiddenAct.some((v) => v < 0)).toBe(true);
  });
});
