import { describe, expect, it } from 'vitest';
import {
  generateMergeSortTrace,
  generatePresetArray,
  generateQuickSortTrace,
  parseSortingInput,
  type SortingPreset,
} from './sorting';

describe('QuickSort invariants', () => {
  it('sorts Random, Nearly Sorted, and Reversed presets (sizes 5..30) with immutable snapshots and monotonic counters', () => {
    const presets: SortingPreset[] = ['random', 'nearly-sorted', 'reversed'];
    for (const preset of presets) {
      for (const size of [5, 12, 30]) {
        const input = generatePresetArray(preset, size, 42);
        const original = [...input];
        const expected = [...input].sort((a, b) => a - b);
        const trace = generateQuickSortTrace(input);
        expect(trace.steps.length).toBeGreaterThan(0);
        expect(input).toEqual(original);
        expect(trace.steps[0].state.values).toEqual(original);
        expect(trace.steps[trace.steps.length - 1].state.values).toEqual(expected);
        let prevCmp = 0;
        let prevSwap = 0;
        for (const step of trace.steps) {
          expect(step.state.comparisons).toBeGreaterThanOrEqual(prevCmp);
          expect(step.state.swaps).toBeGreaterThanOrEqual(prevSwap);
          if (step.state.activeRange) {
            const [lo, hi] = step.state.activeRange;
            expect(lo).toBeGreaterThanOrEqual(0);
            expect(hi).toBeLessThan(size);
            expect(lo).toBeLessThanOrEqual(hi);
          }
          for (const pos of Object.values(step.state.pointers)) {
            expect(pos).toBeGreaterThanOrEqual(0);
            expect(pos).toBeLessThan(size);
          }
          prevCmp = step.state.comparisons;
          prevSwap = step.state.swaps;
        }
      }
    }
  });
});

describe('QuickSort edge cases', () => {
  it('rejects blank, non-numeric, or oversized custom strings and parses valid integer lists', () => {
    expect(parseSortingInput('   ')).toEqual({ ok: false, error: 'Enter comma-separated integers (e.g. 42, 17, 8, 99).' });
    expect(parseSortingInput('10, abc, 5')).toEqual({ ok: false, error: 'Invalid number "abc". Use integers separated by commas.' });
    expect(parseSortingInput(Array.from({ length: 31 }, (_, i) => i + 1).join(','))).toEqual({ ok: false, error: 'Enter at most 30 numbers.' });
    expect(parseSortingInput(' 42, 7, -3, 18 ')).toEqual({ ok: true, values: [42, 7, -3, 18] });
  });

  it('handles 0-element, 1-element, and all-duplicate arrays without throwing', () => {
    expect(generatePresetArray('nearly-sorted', 1)).toEqual([10]);
    expect(generateQuickSortTrace([]).steps[0].state.values).toEqual([]);
    const single = generateQuickSortTrace([7]);
    expect(single.steps[0].state.values).toEqual([7]);
    expect(single.steps[0].state.sortedIndices).toEqual([0]);
    const dupes = generateQuickSortTrace([5, 5, 5, 5]);
    expect(dupes.steps[dupes.steps.length - 1].state.values).toEqual([5, 5, 5, 5]);
  });
});

describe('MergeSort', () => {
  it('sorts presets (5..30) with immutable snapshots, active subarray bounds, and merge write indices', () => {
    const presets: SortingPreset[] = ['random', 'nearly-sorted', 'reversed'];
    for (const preset of presets) {
      for (const size of [5, 12, 30]) {
        const input = generatePresetArray(preset, size, 99);
        const original = [...input];
        const expected = [...input].sort((a, b) => a - b);
        const trace = generateMergeSortTrace(input);

        expect(input).toEqual(original);
        expect(trace.steps[0].state.values).toEqual(original);
        expect(trace.steps[trace.steps.length - 1].state.values).toEqual(expected);
        expect(trace.steps.some((s) => s.state.activeRange !== null && s.state.swapIndices.length > 0)).toBe(true);

        let prevCmp = 0;
        let prevWrites = 0;
        for (const step of trace.steps) {
          expect(step.state.comparisons).toBeGreaterThanOrEqual(prevCmp);
          expect(step.state.swaps).toBeGreaterThanOrEqual(prevWrites);
          if (step.state.activeRange) {
            const [lo, hi] = step.state.activeRange;
            expect(lo).toBeGreaterThanOrEqual(0);
            expect(hi).toBeLessThan(size);
            expect(lo).toBeLessThanOrEqual(hi);
          }
          prevCmp = step.state.comparisons;
          prevWrites = step.state.swaps;
        }
      }
    }
  });

  it('handles 0-element, 1-element, and all-duplicate arrays without throwing', () => {
    expect(generateMergeSortTrace([]).steps[0].state.values).toEqual([]);
    const single = generateMergeSortTrace([7]);
    expect(single.steps[0].state.values).toEqual([7]);
    expect(single.steps[0].state.sortedIndices).toEqual([0]);
    const dupes = generateMergeSortTrace([5, 5, 5, 5]);
    expect(dupes.steps[dupes.steps.length - 1].state.values).toEqual([5, 5, 5, 5]);
  });
});
