import type { TraceResult, TraceStep } from './trace';

export type HeapKind = 'min' | 'max';
export type HeapOpKind = 'push' | 'pop' | 'heapify';
export type HeapScenarioId = 'scheduler' | 'topk' | 'triage';
export const MAX_HEAP_SIZE = 15;

export interface HeapSnapshot {
  readonly values: readonly number[];
  readonly activeIndex: number | null;
  readonly compareIndices: readonly number[];
  readonly swapIndices: readonly number[];
  readonly formula: string;
  readonly op: HeapOpKind;
  readonly poppedValue: number | null;
}

export type HeapOpResult =
  | { readonly ok: true; readonly trace: TraceResult<HeapSnapshot>; readonly finalValues: readonly number[]; readonly poppedValue: number | null }
  | { readonly ok: false; readonly error: string };

export const HEAP_SCENARIOS: readonly { readonly id: HeapScenarioId; readonly label: string; readonly summary: string; readonly values: readonly number[]; readonly pushNext: number }[] = [
  { id: 'scheduler', label: 'Task Scheduler', summary: 'Timer deadlines (ms): smallest deadline fires first in O(log n).', values: [40, 15, 30, 50, 20, 10], pushNext: 5 },
  { id: 'topk', label: 'Top-K Latency Alerts', summary: 'Track slowest API spikes (ms) with a bounded priority queue.', values: [18, 45, 22, 95, 60, 31], pushNext: 82 },
  { id: 'triage', label: 'ER Triage Queue', summary: 'Lower severity score = more urgent patient dispatched next.', values: [5, 2, 4, 8, 3, 1], pushNext: 1 },
];

const hasHigherPriority = (a: number, b: number, kind: HeapKind): boolean => (kind === 'min' ? a < b : a > b);
const heapLabel = (kind: HeapKind): string => (kind === 'min' ? 'Min-Heap' : 'Max-Heap');

export function isValidHeap(values: readonly number[], kind: HeapKind): boolean {
  for (let i = 1; i < values.length; i += 1) {
    const parent = Math.floor((i - 1) / 2);
    if (hasHigherPriority(values[i], values[parent], kind)) return false;
  }
  return true;
}

export function parseHeapValue(raw: string): { readonly ok: true; readonly value: number } | { readonly ok: false; readonly error: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, error: 'Enter an integer value to push.' };
  if (!/^-?\d+$/.test(trimmed)) return { ok: false, error: `Invalid integer "${trimmed}".` };
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value)) return { ok: false, error: `Integer out of safe range: "${trimmed}".` };
  return { ok: true, value: value === 0 ? 0 : value };
}

export function parseHeapArray(raw: string): { readonly ok: true; readonly values: number[] } | { readonly ok: false; readonly error: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, error: `Enter comma-separated integers (max ${MAX_HEAP_SIZE}).` };
  const parts = trimmed.split(',').map((p) => p.trim());
  if (parts.length > MAX_HEAP_SIZE) return { ok: false, error: `Enter at most ${MAX_HEAP_SIZE} integers.` };
  const values: number[] = [];
  for (const part of parts) {
    const parsed = parseHeapValue(part);
    if (!parsed.ok) return parsed;
    values.push(parsed.value);
  }
  return { ok: true, values };
}

interface HeapCtx { arr: number[]; kind: HeapKind; op: HeapOpKind; steps: TraceStep<HeapSnapshot>[]; poppedValue: number | null }

function pushStep(ctx: HeapCtx, description: string, meta: Partial<Omit<HeapSnapshot, 'values' | 'op' | 'poppedValue'>> = {}): void {
  ctx.steps.push({
    index: ctx.steps.length,
    description,
    state: {
      values: [...ctx.arr],
      activeIndex: meta.activeIndex ?? null,
      compareIndices: meta.compareIndices ?? [],
      swapIndices: meta.swapIndices ?? [],
      formula: meta.formula ?? '',
      op: ctx.op,
      poppedValue: ctx.poppedValue,
    },
  });
}

function siftUp(ctx: HeapCtx, startIdx: number): void {
  let i = startIdx;
  while (i > 0) {
    const p = Math.floor((i - 1) / 2);
    const formula = `parent(${i}) = (${i} - 1) // 2 = ${p}`;
    const shouldSwap = hasHigherPriority(ctx.arr[i], ctx.arr[p], ctx.kind);
    const cmpWord = ctx.kind === 'min' ? '<' : '>';
    pushStep(ctx, shouldSwap ? `Compare arr[${i}]=${ctx.arr[i]} ${cmpWord} parent arr[${p}]=${ctx.arr[p]} → bubble up` : `arr[${i}]=${ctx.arr[i]} satisfies ${heapLabel(ctx.kind)} order under parent ${ctx.arr[p]}`, {
      activeIndex: i, compareIndices: [i, p], formula,
    });
    if (!shouldSwap) return;
    [ctx.arr[i], ctx.arr[p]] = [ctx.arr[p], ctx.arr[i]];
    pushStep(ctx, `Swap index ${i} ↔ parent ${p}`, { activeIndex: p, swapIndices: [i, p], formula });
    i = p;
  }
}

export function siftDown(ctx: HeapCtx, startIdx: number): void {
  let i = startIdx;
  const n = ctx.arr.length;
  while (true) {
    const left = 2 * i + 1;
    const right = 2 * i + 2;
    let best = i;
    if (left < n && hasHigherPriority(ctx.arr[left], ctx.arr[best], ctx.kind)) best = left;
    if (right < n && hasHigherPriority(ctx.arr[right], ctx.arr[best], ctx.kind)) best = right;
    const formula = `left(${i})=${left < n ? left : '∅'}, right(${i})=${right < n ? right : '∅'}`;
    if (best === i) {
      pushStep(ctx, `Node [${i}]=${ctx.arr[i]} satisfies ${heapLabel(ctx.kind)} order with children`, { activeIndex: i, formula });
      return;
    }
    pushStep(ctx, `Compare [${i}]=${ctx.arr[i]} with better child [${best}]=${ctx.arr[best]} → sift down`, { activeIndex: i, compareIndices: [i, best], formula });
    [ctx.arr[i], ctx.arr[best]] = [ctx.arr[best], ctx.arr[i]];
    pushStep(ctx, `Swap index ${i} ↔ child ${best}`, { activeIndex: best, swapIndices: [i, best], formula });
    i = best;
  }
}

export function runHeapPushTrace(values: readonly number[], value: number, kind: HeapKind): HeapOpResult {
  if (values.length >= MAX_HEAP_SIZE) return { ok: false, error: `Heap is at max capacity (${MAX_HEAP_SIZE} nodes).` };
  const ctx: HeapCtx = { arr: [...values, value], kind, op: 'push', steps: [], poppedValue: null };
  const idx = ctx.arr.length - 1;
  pushStep(ctx, `Append ${value} at end index ${idx} and sift up`, { activeIndex: idx, formula: `append at idx = ${idx}` });
  siftUp(ctx, idx);
  return {
    ok: true,
    finalValues: [...ctx.arr],
    poppedValue: null,
    trace: { algorithm: `${heapLabel(kind)} (Push)`, complexity: { time: 'O(log n)', space: 'O(1)' }, steps: ctx.steps },
  };
}

export function runHeapPopTrace(values: readonly number[], kind: HeapKind): HeapOpResult {
  if (values.length === 0) return { ok: false, error: 'Heap is empty — nothing to pop.' };
  const popped = values[0];
  const ctx: HeapCtx = { arr: [...values], kind, op: 'pop', steps: [], poppedValue: popped };
  const last = ctx.arr.length - 1;
  pushStep(ctx, `Extract root ${popped} at [0] and move last element [${last}]=${ctx.arr[last]} to root`, { activeIndex: 0, swapIndices: last > 0 ? [0, last] : [], formula: `root = arr[0] (${popped})` });
  if (last === 0) {
    ctx.arr.pop();
    pushStep(ctx, `Popped last element ${popped} — heap is now empty.`, { formula: 'size = 0' });
  } else {
    ctx.arr[0] = ctx.arr.pop()!;
    pushStep(ctx, `Placed ${ctx.arr[0]} at root [0]; sift down to restore ${heapLabel(kind)}`, { activeIndex: 0, formula: 'i = 0' });
    siftDown(ctx, 0);
  }
  return {
    ok: true,
    finalValues: [...ctx.arr],
    poppedValue: popped,
    trace: { algorithm: `${heapLabel(kind)} (Pop)`, complexity: { time: 'O(log n)', space: 'O(1)' }, steps: ctx.steps },
  };
}

export function runHeapScenarioTrace(kind: HeapKind, scenarioId: HeapScenarioId): { trace: TraceResult<HeapSnapshot>; finalValues: readonly number[] } {
  const scenario = HEAP_SCENARIOS.find((s) => s.id === scenarioId) ?? HEAP_SCENARIOS[0];
  let values: number[] = [];
  const steps: TraceStep<HeapSnapshot>[] = [];
  for (const val of scenario.values) {
    const res = runHeapPushTrace(values, val, kind);
    if (!res.ok) continue;
    for (const s of res.trace.steps) steps.push({ ...s, index: steps.length });
    values = [...res.finalValues];
  }
  return { finalValues: values, trace: { algorithm: `${heapLabel(kind)} (${scenario.label})`, complexity: { time: 'O(log n) push/pop', space: 'O(n)' }, steps } };
}

export function runHeapifyTrace(values: readonly number[], kind: HeapKind): HeapOpResult {
  if (values.length > MAX_HEAP_SIZE) return { ok: false, error: `Enter at most ${MAX_HEAP_SIZE} integers.` };
  const ctx: HeapCtx = { arr: [...values], kind, op: 'heapify', steps: [], poppedValue: null };
  if (ctx.arr.length <= 1) {
    pushStep(ctx, 'Array has fewer than 2 elements — already a valid heap.', { activeIndex: ctx.arr.length === 1 ? 0 : null, formula: `n = ${ctx.arr.length}` });
  } else {
    const start = Math.floor(ctx.arr.length / 2) - 1;
    pushStep(ctx, `Bottom-up Heapify: sift down internal nodes from index ${start} down to 0`, { activeIndex: start, formula: `start = n // 2 - 1 = ${start}` });
    for (let i = start; i >= 0; i -= 1) {
      pushStep(ctx, `Sift down subtree rooted at index [${i}]=${ctx.arr[i]}`, { activeIndex: i, formula: `i = ${i} (parent of ${2 * i + 1})` });
      siftDown(ctx, i);
    }
    pushStep(ctx, `Heapify complete — valid ${heapLabel(kind)} built in O(n).`, { formula: `root = arr[0] (${ctx.arr[0]})` });
  }
  return {
    ok: true,
    finalValues: [...ctx.arr],
    poppedValue: null,
    trace: { algorithm: `${heapLabel(kind)} (Heapify)`, complexity: { time: 'O(n)', space: 'O(1)' }, steps: ctx.steps },
  };
}
