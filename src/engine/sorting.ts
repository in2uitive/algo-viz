import type { TraceResult, TraceStep } from './trace';

export type SortingPreset = 'random' | 'nearly-sorted' | 'reversed';
export interface OperationCallout { readonly index: number; readonly text: string }
export interface SortingSnapshot {
  readonly values: readonly number[];
  readonly activeIndices: readonly number[];
  readonly swapIndices: readonly number[];
  readonly pivotIndex: number | null;
  readonly activeRange: readonly [number, number] | null;
  readonly pointers: Readonly<Record<string, number>>;
  readonly sortedIndices: readonly number[];
  readonly comparisons: number;
  readonly swaps: number;
  readonly callout: OperationCallout | null;
}

export type ParseSortingResult = { readonly ok: true; readonly values: number[] } | { readonly ok: false; readonly error: string };

export function parseSortingInput(raw: string): ParseSortingResult {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, error: 'Enter comma-separated integers (e.g. 42, 17, 8, 99).' };
  const parts = trimmed.split(',').map((p) => p.trim());
  if (parts.length > 30) return { ok: false, error: 'Enter at most 30 numbers.' };
  const values: number[] = [];
  for (const part of parts) {
    if (!/^-?\d+$/.test(part)) return { ok: false, error: `Invalid number "${part}". Use integers separated by commas.` };
    values.push(Number(part));
  }
  return { ok: true, values };
}

const nextSeed = (s: number) => (s * 1664525 + 1013904223) >>> 0;

export function generatePresetArray(preset: SortingPreset, size: number, seed = 1337): number[] {
  const n = Math.max(0, Math.min(30, Math.floor(size)));
  if (n <= 1) return n === 0 ? [] : [10];
  const step = Math.max(1, Math.floor(90 / n));
  const arr = Array.from({ length: n }, (_, i) => 10 + i * step);
  if (preset === 'reversed') return arr.reverse();
  let s = seed >>> 0;
  if (preset === 'nearly-sorted') {
    for (let k = 0; k < Math.max(1, Math.floor(n / 5)); k += 1) {
      s = nextSeed(s);
      const i = s % Math.max(1, n - 1);
      [arr[i], arr[i + 1]] = [arr[i + 1], arr[i]];
    }
    return arr;
  }
  for (let i = n - 1; i > 0; i -= 1) {
    s = nextSeed(s);
    const j = s % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

interface QuickCtx { arr: number[]; sorted: Set<number>; steps: TraceStep<SortingSnapshot>[]; comparisons: number; swaps: number }

function recordStep(ctx: QuickCtx, description: string, hl: Partial<SortingSnapshot> = {}): void {
  ctx.steps.push({
    index: ctx.steps.length,
    description,
    state: {
      values: [...ctx.arr],
      activeIndices: hl.activeIndices ?? [],
      swapIndices: hl.swapIndices ?? [],
      pivotIndex: hl.pivotIndex ?? null,
      activeRange: hl.activeRange ?? null,
      pointers: hl.pointers ?? {},
      sortedIndices: [...ctx.sorted].sort((a, b) => a - b),
      comparisons: ctx.comparisons,
      swaps: ctx.swaps,
      callout: hl.callout ?? null,
    },
  });
}

function swapAndRecord(
  ctx: QuickCtx,
  i: number,
  j: number,
  pivotIndex: number,
  range: readonly [number, number],
  pointers: Readonly<Record<string, number>>,
  note: string,
  reason: string,
): void {
  [ctx.arr[i], ctx.arr[j]] = [ctx.arr[j], ctx.arr[i]];
  ctx.swaps += 1;
  recordStep(ctx, note, {
    swapIndices: [i, j],
    pivotIndex,
    activeRange: range,
    pointers,
    callout: { index: i, text: reason },
  });
}

function partition(ctx: QuickCtx, low: number, high: number): number {
  const pivot = ctx.arr[high];
  const range: readonly [number, number] = [low, high];
  recordStep(ctx, `Choose pivot ${pivot} at index ${high} in [${low}..${high}]`, {
    pivotIndex: high,
    activeRange: range,
    pointers: { i: low, P: high },
    callout: { index: high, text: `Pivot = ${pivot}: move values ≤ ${pivot} left` },
  });
  let store = low;
  for (let j = low; j < high; j += 1) {
    ctx.comparisons += 1;
    const val = ctx.arr[j];
    const fitsLeft = val <= pivot;
    const cmpWhy = fitsLeft ? `${val} ≤ ${pivot}: belongs in left partition` : `${val} > ${pivot}: stays right of pivot`;
    recordStep(ctx, `Compare arr[${j}]=${val} with pivot ${pivot}`, {
      activeIndices: [j, high],
      pivotIndex: high,
      activeRange: range,
      pointers: { i: store, j, P: high },
      callout: { index: j, text: cmpWhy },
    });
    if (fitsLeft) {
      if (store !== j) {
        swapAndRecord(
          ctx, store, j, high, range, { i: store, j, P: high },
          `Swap indices ${store} and ${j}`,
          `Swap ${val} ↔ ${ctx.arr[store]}: pack ${val} ≤ ${pivot} into left side`,
        );
      }
      store += 1;
    }
  }
  if (store !== high) {
    swapAndRecord(
      ctx, store, high, store, range, { i: store, P: store },
      `Place pivot ${pivot} at final index ${store}`,
      `Place pivot ${pivot} at [${store}]: left ≤ ${pivot} < right`,
    );
  } else {
    recordStep(ctx, `Pivot ${pivot} stays at final index ${store}`, {
      pivotIndex: store,
      activeRange: range,
      pointers: { P: store },
      callout: { index: store, text: `Pivot ${pivot} stays at [${store}]: already largest in [${low}..${high}]` },
    });
  }
  ctx.sorted.add(store);
  return store;
}

function quickSortRange(ctx: QuickCtx, low: number, high: number): void {
  if (low >= high) { if (low === high) ctx.sorted.add(low); return; }
  const p = partition(ctx, low, high);
  quickSortRange(ctx, low, p - 1);
  quickSortRange(ctx, p + 1, high);
}

export function generateQuickSortTrace(input: readonly number[]): TraceResult<SortingSnapshot> {
  const ctx: QuickCtx = { arr: [...input], sorted: new Set(), steps: [], comparisons: 0, swaps: 0 };
  if (ctx.arr.length <= 1) {
    if (ctx.arr.length === 1) ctx.sorted.add(0);
    recordStep(ctx, 'Array has fewer than 2 elements — already sorted.');
  } else {
    recordStep(ctx, `Start QuickSort on ${ctx.arr.length} elements.`);
    quickSortRange(ctx, 0, ctx.arr.length - 1);
    ctx.arr.forEach((_, i) => ctx.sorted.add(i));
    recordStep(ctx, `QuickSort complete (${ctx.comparisons} comparisons, ${ctx.swaps} swaps).`);
  }
  return { algorithm: 'QuickSort', complexity: { time: 'O(n log n) avg / O(n²) worst', space: 'O(log n)' }, steps: ctx.steps };
}
