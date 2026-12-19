import { describe, expect, it } from 'vitest';
import {
  KV_SCENARIOS,
  MAX_KV_TOKENS,
  generateKvCacheTrace,
} from './kvCache';

describe('KV Cache invariants', () => {
  it('computes exact cumulative cached vs uncached QKV work and saves compute for seq length > 1', () => {
    const sc = KV_SCENARIOS[0];
    const trace = generateKvCacheTrace(sc, true);
    const last = trace.steps[trace.steps.length - 1].state;
    const totalTokens = sc.promptTokens.length + sc.decodeTokens.length;

    expect(last.cachedTokens).toHaveLength(totalTokens);
    expect(last.cachedOps).toBe(totalTokens);
    const expectedUncached =
      sc.promptTokens.length +
      sc.decodeTokens.reduce((acc, _, i) => acc + sc.promptTokens.length + i + 1, 0);
    expect(last.uncachedOps).toBe(expectedUncached);
    expect(last.cachedOps).toBeLessThan(last.uncachedOps);
    expect(trace.steps[0].state.cachedTokens).not.toBe(last.cachedTokens);
  });
});

describe('KV Cache edge cases', () => {
  it('handles empty/reset scenario and caps total tokens at MAX_KV_TOKENS cleanly', () => {
    const empty = generateKvCacheTrace(
      { id: 'empty', label: 'Empty', summary: '', promptTokens: [], decodeTokens: [] },
      true,
    );
    expect(empty.steps[0].state.cachedTokens).toEqual([]);
    expect(empty.steps[0].state.savedPercent).toBe(0);

    const long = generateKvCacheTrace(
      {
        id: 'long',
        label: 'Long',
        summary: '',
        promptTokens: ['a', 'b'],
        decodeTokens: Array.from({ length: 20 }, (_, i) => `t${i}`),
      },
      true,
    );
    expect(long.steps.at(-1)!.state.cachedTokens).toHaveLength(MAX_KV_TOKENS);
  });
});
