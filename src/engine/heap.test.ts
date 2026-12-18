import { describe, expect, it } from 'vitest';
import {
  isValidHeap,
  MAX_HEAP_SIZE,
  parseHeapArray,
  parseHeapValue,
  runHeapifyTrace,
  runHeapPopTrace,
  runHeapPushTrace,
  type HeapKind,
} from './heap';

describe('Heap push/pop invariants', () => {
  it('maintains Min-Heap and Max-Heap invariants on push and pops exact extremes without mutating caller input', () => {
    for (const kind of ['min', 'max'] as HeapKind[]) {
      let heap: number[] = [];
      const inputs = [42, 17, 65, 8, 29, 8, 91];
      for (const val of inputs) {
        const before = [...heap];
        const res = runHeapPushTrace(heap, val, kind);
        expect(res.ok).toBe(true);
        if (!res.ok) continue;
        expect(heap).toEqual(before);
        expect(isValidHeap(res.finalValues, kind)).toBe(true);
        expect(res.trace.steps.some((s) => s.state.formula.length > 0)).toBe(true);
        heap = [...res.finalValues];
      }

      const popped: number[] = [];
      while (heap.length > 0) {
        const expectedRoot = kind === 'min' ? Math.min(...heap) : Math.max(...heap);
        const res = runHeapPopTrace(heap, kind);
        expect(res.ok).toBe(true);
        if (!res.ok) break;
        expect(res.poppedValue).toBe(expectedRoot);
        expect(isValidHeap(res.finalValues, kind)).toBe(true);
        popped.push(res.poppedValue as number);
        heap = [...res.finalValues];
      }

      const expectedOrder = [...inputs].sort((a, b) => (kind === 'min' ? a - b : b - a));
      expect(popped).toEqual(expectedOrder);
    }
  });
});

describe('Heap edge cases', () => {
  it('rejects blank/non-integer push input, 15-node capacity overflow, and pop on empty heap without mutation', () => {
    expect(parseHeapValue('   ')).toEqual({ ok: false, error: 'Enter an integer value to push.' });
    expect(parseHeapValue('12.5')).toEqual({ ok: false, error: 'Invalid integer "12.5".' });
    expect(parseHeapValue(' -7 ')).toEqual({ ok: true, value: -7 });

    const full = Array.from({ length: MAX_HEAP_SIZE }, (_, i) => i + 1);
    const fullCopy = [...full];
    const pushFull = runHeapPushTrace(full, 99, 'min');
    expect(pushFull).toEqual({ ok: false, error: `Heap is at max capacity (${MAX_HEAP_SIZE} nodes).` });
    expect(full).toEqual(fullCopy);

    expect(runHeapPopTrace([], 'min')).toEqual({ ok: false, error: 'Heap is empty — nothing to pop.' });
  });
});

describe('Heapify', () => {
  it('builds valid Min/Max heaps bottom-up from reversed, duplicate, and 0/1-element arrays', () => {
    expect(isValidHeap([20, 10], 'min')).toBe(false);
    expect(isValidHeap([10, 20], 'max')).toBe(false);

    for (const kind of ['min', 'max'] as HeapKind[]) {
      for (const sample of [[], [7], [9, 8, 7, 6, 5, 4, 3, 2, 1], [5, 5, 2, 8, 2, 8]]) {
        const before = [...sample];
        const res = runHeapifyTrace(sample, kind);
        expect(res.ok).toBe(true);
        if (!res.ok) continue;
        expect(sample).toEqual(before);
        expect(isValidHeap(res.finalValues, kind)).toBe(true);
        expect([...res.finalValues].sort((a, b) => a - b)).toEqual([...sample].sort((a, b) => a - b));
        if (sample.length >= 2) {
          const expectedStart = Math.floor(sample.length / 2) - 1;
          expect(res.trace.steps[0].state.formula).toContain(String(expectedStart));
        }
      }
    }
  });

  it('rejects blank, non-numeric, unsafe integer, or >15-element heapify inputs', () => {
    expect(parseHeapArray('   ')).toEqual({ ok: false, error: 'Enter comma-separated integers (max 15).' });
    expect(parseHeapArray('10, bad, 3')).toEqual({ ok: false, error: 'Invalid integer "bad".' });
    expect(parseHeapArray('9007199254740993')).toEqual({ ok: false, error: 'Integer out of safe range: "9007199254740993".' });
    expect(parseHeapArray(Array.from({ length: 16 }, (_, i) => i + 1).join(','))).toEqual({ ok: false, error: `Enter at most ${MAX_HEAP_SIZE} integers.` });
    expect(parseHeapArray(' 9, 4, 7, 1 ')).toEqual({ ok: true, values: [9, 4, 7, 1] });
  });
});
