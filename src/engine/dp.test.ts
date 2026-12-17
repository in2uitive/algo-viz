import { describe, expect, it } from 'vitest';
import {
  generateKnapsackTrace,
  generateLcsTrace,
  validateKnapsackInput,
  validateLcsInput,
  type KnapsackItem,
} from './dp';

describe('DP invariants', () => {
  it('computes exact optimal value, dependency coordinates, and valid backtracking for 0/1 Knapsack', () => {
    const items: KnapsackItem[] = [
      { name: 'Gem', weight: 2, value: 3 },
      { name: 'Coin', weight: 3, value: 4 },
      { name: 'Crown', weight: 4, value: 5 },
      { name: 'Relic', weight: 5, value: 8 },
    ];
    const trace = generateKnapsackTrace(items, 7);
    const finalState = trace.steps[trace.steps.length - 1].state;

    expect(finalState.optimalValue).toBe(11);
    expect(finalState.backtrackPath.length).toBeGreaterThan(0);
    expect(trace.steps.some((s) => s.state.dependsOn.length > 0)).toBe(true);
    expect(trace.steps.some((s) => s.state.phase === 'backtrack')).toBe(true);

    const chosen = items.filter((it) => finalState.solutionSummary.includes(it.name));
    expect(chosen.reduce((sum, it) => sum + it.weight, 0)).toBeLessThanOrEqual(7);
    expect(chosen.reduce((sum, it) => sum + it.value, 0)).toBe(11);
  });

  it('computes exact LCS length, dependency coordinates, and valid common subsequence via backtracking', () => {
    const trace = generateLcsTrace('ABCBDAB', 'BDCABA');
    const finalState = trace.steps[trace.steps.length - 1].state;

    expect(finalState.optimalValue).toBe(4);
    expect(finalState.solutionSummary).toHaveLength(4);
    expect(finalState.backtrackPath.length).toBeGreaterThan(0);
    expect(trace.steps.some((s) => s.state.dependsOn.length > 0)).toBe(true);

    const isSubseq = (sub: string, full: string) => {
      let i = 0;
      for (const ch of full) if (i < sub.length && ch === sub[i]) i += 1;
      return i === sub.length;
    };
    expect(isSubseq(finalState.solutionSummary, 'ABCBDAB')).toBe(true);
    expect(isSubseq(finalState.solutionSummary, 'BDCABA')).toBe(true);
  });
});

describe('DP edge cases', () => {
  it('validates LCS and Knapsack bounds with explicit errors', () => {
    expect(validateLcsInput('ABCDEFGHIJK', 'ABC')).toEqual({ ok: false, error: 'Each LCS string must be at most 10 characters.' });
    expect(validateKnapsackInput([], 13)).toEqual({ ok: false, error: 'Capacity must be an integer between 0 and 12.' });
    expect(validateKnapsackInput([{ name: 'Bad', weight: -1, value: 5 }], 5)).toEqual({ ok: false, error: 'Item weights must be >= 1 and values must be >= 0.' });
    const seven = Array.from({ length: 7 }, (_, i) => ({ name: `I${i}`, weight: 1, value: 1 }));
    expect(validateKnapsackInput(seven, 5)).toEqual({ ok: false, error: 'Knapsack supports at most 6 items.' });
  });

  it('handles empty LCS strings and zero Knapsack capacity with optimal value 0', () => {
    const emptyLcs = generateLcsTrace('', 'ABC');
    expect(emptyLcs.steps[emptyLcs.steps.length - 1].state.optimalValue).toBe(0);
    expect(emptyLcs.steps[emptyLcs.steps.length - 1].state.solutionSummary).toBe('');

    const zeroCap = generateKnapsackTrace([{ name: 'Gem', weight: 2, value: 5 }], 0);
    expect(zeroCap.steps[zeroCap.steps.length - 1].state.optimalValue).toBe(0);
  });
});
