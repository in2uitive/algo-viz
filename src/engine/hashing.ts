import type { TraceResult, TraceStep } from './trace';

export type HashMode = 'chaining' | 'probing';
export const MAX_HASH_CAPACITY = 32;
export const LOAD_FACTOR_THRESHOLD = 0.75;

export interface HashEntry { readonly key: string; readonly value: string }
export interface HashSlot { readonly entries: readonly HashEntry[]; readonly tombstone: boolean }
export interface HashTableState { readonly mode: HashMode; readonly capacity: number; readonly size: number; readonly slots: readonly HashSlot[] }
export interface HashSnapshot { readonly table: HashTableState; readonly activeBucket: number | null; readonly probedBuckets: readonly number[]; readonly hashCalc: string; readonly rehashing: boolean }
export type HashOperation = { readonly type: 'insert'; readonly key: string; readonly value: string } | { readonly type: 'search' | 'delete'; readonly key: string };
export type HashRunResult =
  | { readonly ok: true; readonly trace: TraceResult<HashSnapshot>; readonly finalState: HashTableState; readonly foundValue: string | null }
  | { readonly ok: false; readonly error: string };

export function computeHash(key: string): number {
  let h = 0;
  for (let i = 0; i < key.length; i += 1) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return h;
}

export function createHashTableState(mode: HashMode, capacity = 8): HashTableState {
  const cap = Math.max(4, Math.min(MAX_HASH_CAPACITY, capacity));
  return { mode, capacity: cap, size: 0, slots: Array.from({ length: cap }, () => ({ entries: [], tombstone: false })) };
}

interface MutSlot { entries: HashEntry[]; tombstone: boolean }
interface HashCtx { mode: HashMode; capacity: number; size: number; slots: MutSlot[]; steps: TraceStep<HashSnapshot>[] }

const algoName = (m: HashMode) => (m === 'chaining' ? 'Hash Table (Separate Chaining)' : 'Hash Table (Linear Probing)');
const cloneSlots = (slots: readonly HashSlot[]): MutSlot[] => slots.map((s) => ({ entries: s.entries.map((e) => ({ ...e })), tombstone: s.tombstone }));
const cloneState = (ctx: HashCtx): HashTableState => ({ mode: ctx.mode, capacity: ctx.capacity, size: ctx.size, slots: cloneSlots(ctx.slots) });

function pushStep(ctx: HashCtx, description: string, meta: Partial<Omit<HashSnapshot, 'table'>> = {}): void {
  ctx.steps.push({
    index: ctx.steps.length,
    description,
    state: { table: cloneState(ctx), activeBucket: meta.activeBucket ?? null, probedBuckets: meta.probedBuckets ?? [], hashCalc: meta.hashCalc ?? '', rehashing: meta.rehashing ?? false },
  });
}

function probeSlot(ctx: HashCtx, key: string, start: number): { found: number; insertAt: number; visited: number[] } {
  let firstTombstone = -1;
  const visited: number[] = [];
  for (let offset = 0; offset < ctx.capacity; offset += 1) {
    const idx = (start + offset) % ctx.capacity;
    visited.push(idx);
    const slot = ctx.slots[idx];
    if (slot.entries.length > 0 && slot.entries[0].key === key) return { found: idx, insertAt: idx, visited };
    if (slot.entries.length === 0) {
      if (slot.tombstone) { if (firstTombstone === -1) firstTombstone = idx; continue; }
      return { found: -1, insertAt: firstTombstone !== -1 ? firstTombstone : idx, visited };
    }
  }
  return { found: -1, insertAt: firstTombstone, visited };
}

function rehashIfNeeded(ctx: HashCtx): void {
  if (ctx.size / ctx.capacity <= LOAD_FACTOR_THRESHOLD || ctx.capacity >= MAX_HASH_CAPACITY) return;
  const oldEntries = ctx.slots.flatMap((slot) => slot.entries.map((e) => ({ ...e })));
  const nextCap = Math.min(MAX_HASH_CAPACITY, ctx.capacity * 2);
  pushStep(ctx, `Load factor ${(ctx.size / ctx.capacity).toFixed(2)} > ${LOAD_FACTOR_THRESHOLD} — resize ${ctx.capacity} → ${nextCap} & rehash`, { hashCalc: `resize(${ctx.capacity} → ${nextCap})`, rehashing: true });
  ctx.capacity = nextCap;
  ctx.slots = Array.from({ length: nextCap }, () => ({ entries: [], tombstone: false }));
  for (const entry of oldEntries) {
    const raw = computeHash(entry.key);
    const bucket = raw % nextCap;
    const calc = `rehash("${entry.key}") = ${raw} % ${nextCap} = ${bucket}`;
    if (ctx.mode === 'chaining') {
      ctx.slots[bucket].entries.push(entry);
      pushStep(ctx, `Rehash "${entry.key}" into bucket ${bucket}`, { activeBucket: bucket, hashCalc: calc, rehashing: true });
    } else {
      const { insertAt, visited } = probeSlot(ctx, entry.key, bucket);
      ctx.slots[insertAt] = { entries: [entry], tombstone: false };
      pushStep(ctx, `Rehash "${entry.key}" into slot ${insertAt}`, { activeBucket: insertAt, probedBuckets: visited, hashCalc: calc, rehashing: true });
    }
  }
}

function applyInsert(ctx: HashCtx, key: string, value: string, bucket: number, calc: string): void {
  if (ctx.mode === 'chaining') {
    const list = ctx.slots[bucket].entries;
    pushStep(ctx, `Inspect bucket ${bucket} chain (${list.length} item${list.length === 1 ? '' : 's'}) for "${key}"`, { activeBucket: bucket, hashCalc: calc });
    const existing = list.findIndex((e) => e.key === key);
    if (existing >= 0) { list[existing] = { key, value }; pushStep(ctx, `Updated "${key}" = "${value}" in bucket ${bucket}`, { activeBucket: bucket, hashCalc: calc }); }
    else { list.push({ key, value }); ctx.size += 1; pushStep(ctx, `Appended "${key}": "${value}" to bucket ${bucket} chain`, { activeBucket: bucket, hashCalc: calc }); }
  } else {
    const { found, insertAt, visited } = probeSlot(ctx, key, bucket);
    if (insertAt === -1) { pushStep(ctx, `Table full at ${ctx.capacity} slots — cannot insert "${key}"`, { probedBuckets: visited, hashCalc: calc }); return; }
    ctx.slots[insertAt] = { entries: [{ key, value }], tombstone: false };
    if (found === -1) ctx.size += 1;
    pushStep(ctx, `${found >= 0 ? 'Updated' : 'Placed'} "${key}": "${value}" at slot ${insertAt} (${visited.length} probe${visited.length > 1 ? 's' : ''})`, { activeBucket: insertAt, probedBuckets: visited, hashCalc: calc });
  }
  rehashIfNeeded(ctx);
}

function applySearch(ctx: HashCtx, key: string, bucket: number, calc: string): string | null {
  if (ctx.mode === 'chaining') {
    const list = ctx.slots[bucket].entries;
    pushStep(ctx, `Inspect bucket ${bucket} chain (${list.length} item${list.length === 1 ? '' : 's'}) for "${key}"`, { activeBucket: bucket, hashCalc: calc });
    const match = list.find((e) => e.key === key);
    pushStep(ctx, match ? `Found "${key}" = "${match.value}" in bucket ${bucket}` : `"${key}" not found in bucket ${bucket}`, { activeBucket: bucket, hashCalc: calc });
    return match ? match.value : null;
  }
  const { found, visited } = probeSlot(ctx, key, bucket);
  const val = found >= 0 ? ctx.slots[found].entries[0].value : null;
  pushStep(ctx, val !== null ? `Found "${key}" = "${val}" at slot ${found}` : `"${key}" not found after probing ${visited.length} slot(s)`, { activeBucket: found >= 0 ? found : bucket, probedBuckets: visited, hashCalc: calc });
  return val;
}

function applyDelete(ctx: HashCtx, key: string, bucket: number, calc: string): void {
  if (ctx.mode === 'chaining') {
    const list = ctx.slots[bucket].entries;
    pushStep(ctx, `Inspect bucket ${bucket} chain (${list.length} item${list.length === 1 ? '' : 's'}) for "${key}"`, { activeBucket: bucket, hashCalc: calc });
    const idx = list.findIndex((e) => e.key === key);
    if (idx >= 0) { list.splice(idx, 1); ctx.size -= 1; pushStep(ctx, `Removed "${key}" from bucket ${bucket}`, { activeBucket: bucket, hashCalc: calc }); }
    else pushStep(ctx, `"${key}" not found in bucket ${bucket}`, { activeBucket: bucket, hashCalc: calc });
    return;
  }
  const { found, visited } = probeSlot(ctx, key, bucket);
  if (found >= 0) {
    pushStep(ctx, `Probe from slot ${bucket} → located "${key}" at slot ${found}`, { activeBucket: found, probedBuckets: visited, hashCalc: calc });
    ctx.slots[found] = { entries: [], tombstone: true };
    ctx.size -= 1;
    pushStep(ctx, `Deleted "${key}" at slot ${found} (marked TOMBSTONE to preserve probe chains)`, { activeBucket: found, probedBuckets: visited, hashCalc: calc });
  } else pushStep(ctx, `"${key}" not found to delete`, { activeBucket: bucket, probedBuckets: visited, hashCalc: calc });
}

export function runHashOperationTrace(initial: HashTableState, op: HashOperation): HashRunResult {
  const key = op.key.trim();
  if (!key) return { ok: false, error: 'Key cannot be empty.' };
  const ctx: HashCtx = { mode: initial.mode, capacity: initial.capacity, size: initial.size, slots: cloneSlots(initial.slots), steps: [] };
  const raw = computeHash(key);
  const bucket = raw % ctx.capacity;
  const calc = `hash("${key}") = ${raw} % ${ctx.capacity} = ${bucket}`;
  pushStep(ctx, `Compute ${calc}`, { activeBucket: bucket, hashCalc: calc });

  let foundValue: string | null = null;
  if (op.type === 'insert') applyInsert(ctx, key, op.value.trim() || '1', bucket, calc);
  else if (op.type === 'search') foundValue = applySearch(ctx, key, bucket, calc);
  else applyDelete(ctx, key, bucket, calc);

  return { ok: true, foundValue, finalState: cloneState(ctx), trace: { algorithm: algoName(ctx.mode), complexity: { time: 'O(1) avg / O(n) worst', space: 'O(n)' }, steps: ctx.steps } };
}

export type HashScenarioId = 'gateway' | 'shortener' | 'dns';

export const HASH_SCENARIOS: readonly { readonly id: HashScenarioId; readonly label: string; readonly summary: string; readonly ops: readonly HashOperation[] }[] = [
  {
    id: 'gateway',
    label: 'API Gateway',
    summary: 'insert(auth, cache, queue) → delete(cache) → insert(db, cdn)',
    ops: [
      { type: 'insert', key: 'auth', value: 'jwt' },
      { type: 'insert', key: 'cache', value: 'redis' },
      { type: 'insert', key: 'queue', value: 'kafka' },
      { type: 'delete', key: 'cache' },
      { type: 'insert', key: 'db', value: 'pg' },
      { type: 'insert', key: 'cdn', value: 'edge' },
    ],
  },
  {
    id: 'shortener',
    label: 'URL Shortener',
    summary: 'Map short codes (a7f2, k9q1, m3x8, p4z0, r2v5) → destination routes',
    ops: [
      { type: 'insert', key: 'a7f2', value: '/docs' },
      { type: 'insert', key: 'k9q1', value: '/blog' },
      { type: 'insert', key: 'm3x8', value: '/app' },
      { type: 'insert', key: 'p4z0', value: '/api' },
      { type: 'insert', key: 'r2v5', value: '/help' },
    ],
  },
  {
    id: 'dns',
    label: 'DNS Cache',
    summary: 'Cache hostname → IP (api.io, cdn.io, db.io) → expire cdn.io → add auth.io, pay.io',
    ops: [
      { type: 'insert', key: 'api.io', value: '10.0.1.4' },
      { type: 'insert', key: 'cdn.io', value: '10.0.2.9' },
      { type: 'insert', key: 'db.io', value: '10.0.3.2' },
      { type: 'delete', key: 'cdn.io' },
      { type: 'insert', key: 'auth.io', value: '10.0.4.7' },
      { type: 'insert', key: 'pay.io', value: '10.0.5.1' },
    ],
  },
];

export function runHashPresetTrace(mode: HashMode, scenarioId: HashScenarioId = 'gateway'): { trace: TraceResult<HashSnapshot>; finalState: HashTableState } {
  let state = createHashTableState(mode, 4);
  const steps: TraceStep<HashSnapshot>[] = [];
  const scenario = HASH_SCENARIOS.find((s) => s.id === scenarioId) ?? HASH_SCENARIOS[0];
  for (const op of scenario.ops) {
    const res = runHashOperationTrace(state, op);
    if (!res.ok) continue;
    for (const s of res.trace.steps) steps.push({ ...s, index: steps.length });
    state = res.finalState;
  }
  return { finalState: state, trace: { algorithm: algoName(mode), complexity: { time: 'O(1) avg / O(n) worst', space: 'O(n)' }, steps } };
}
