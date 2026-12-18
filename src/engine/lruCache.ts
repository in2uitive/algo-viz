import type { TraceResult, TraceStep } from './trace';

export const MIN_LRU_CAPACITY = 2;
export const MAX_LRU_CAPACITY = 6;

export interface LruEntry { readonly key: string; readonly value: string; readonly nodeId: string }
export type LruOpKind = 'init' | 'get' | 'put';
export type LruOutcome = 'hit' | 'miss' | 'inserted' | 'updated' | 'evicted' | 'error' | null;

export interface LruSnapshot {
  readonly capacity: number;
  readonly order: readonly LruEntry[];
  readonly mapEntries: readonly LruEntry[];
  readonly activeKey: string | null;
  readonly evictedKey: string | null;
  readonly lastOutcome: LruOutcome;
  readonly hits: number;
  readonly misses: number;
  readonly evictions: number;
  readonly op: LruOpKind;
  readonly statusMessage: string | null;
}

export interface LruScenario {
  readonly id: string;
  readonly label: string;
  readonly summary: string;
  readonly capacity: number;
  readonly initialOps: readonly { readonly op: 'put' | 'get'; readonly key: string; readonly value?: string }[];
}

export const LRU_SCENARIOS: readonly LruScenario[] = [
  {
    id: 'api-cache',
    label: 'API Response Cache',
    summary: 'Capacity 3: hot endpoint promoted to MRU, stale endpoint evicted at cap',
    capacity: 3,
    initialOps: [
      { op: 'put', key: '/users/1', value: '200 OK' },
      { op: 'put', key: '/posts/7', value: '200 OK' },
      { op: 'put', key: '/feed', value: '200 OK' },
      { op: 'get', key: '/users/1' },
      { op: 'put', key: '/search', value: '200 OK' },
    ],
  },
  {
    id: 'cdn-hot',
    label: 'CDN Hot Objects',
    summary: 'Capacity 4: edge cache keeps frequently requested static assets warm',
    capacity: 4,
    initialOps: [
      { op: 'put', key: 'hero.webp', value: '42KB' },
      { op: 'put', key: 'app.js', value: '88KB' },
      { op: 'put', key: 'style.css', value: '14KB' },
      { op: 'put', key: 'logo.svg', value: '4KB' },
      { op: 'get', key: 'app.js' },
      { op: 'put', key: 'video.m3u8', value: '12KB' },
    ],
  },
];

const clampCap = (cap: number): number => Math.max(MIN_LRU_CAPACITY, Math.min(MAX_LRU_CAPACITY, Math.floor(cap)));

function toMapEntries(order: readonly LruEntry[]): LruEntry[] {
  return [...order].map((e) => ({ ...e })).sort((a, b) => a.key.localeCompare(b.key));
}

function nextNodeId(order: readonly LruEntry[]): string {
  const used = new Set(order.map((n) => n.nodeId));
  for (let i = 1; i <= 99; i += 1) {
    const id = `n${i}`;
    if (!used.has(id)) return id;
  }
  return `n${order.length + 1}`;
}

export function createEmptyLruState(capacity: number): LruSnapshot {
  return { capacity: clampCap(capacity), order: [], mapEntries: [], activeKey: null, evictedKey: null, lastOutcome: null, hits: 0, misses: 0, evictions: 0, op: 'init', statusMessage: null };
}

function makeStep(index: number, state: LruSnapshot, description: string): TraceStep<LruSnapshot> {
  const order = state.order.map((n) => ({ ...n }));
  return { index, description, state: { ...state, order, mapEntries: toMapEntries(order) } };
}

const wrapLru = (algorithm: string, steps: readonly TraceStep<LruSnapshot>[]): TraceResult<LruSnapshot> => ({
  algorithm, complexity: { time: 'O(1) get / put', space: 'O(capacity)' }, steps,
});

export function generateLruGetTrace(current: LruSnapshot, rawKey: string): TraceResult<LruSnapshot> {
  const key = rawKey.trim();
  if (!key) return wrapLru('LRU Get', [makeStep(0, { ...current, activeKey: null, evictedKey: null, lastOutcome: 'error', op: 'get', statusMessage: 'Key cannot be blank.' }, 'Key cannot be blank.')]);
  const s0 = makeStep(0, { ...current, activeKey: key, evictedKey: null, lastOutcome: null, op: 'get', statusMessage: null }, `Hash Map lookup for "${key}" in O(1).`);
  const found = current.order.find((n) => n.key === key);
  if (!found) {
    return wrapLru('LRU Get', [s0, makeStep(1, { ...current, activeKey: key, evictedKey: null, lastOutcome: 'miss', misses: current.misses + 1, op: 'get', statusMessage: null }, `Cache MISS for "${key}" → return -1 (list order unchanged).`)]);
  }
  const promoted = [found, ...current.order.filter((n) => n.key !== key)];
  return wrapLru('LRU Get', [s0, makeStep(1, { ...current, order: promoted, activeKey: key, evictedKey: null, lastOutcome: 'hit', hits: current.hits + 1, op: 'get', statusMessage: null }, `Cache HIT "${key}" → "${found.value}". Promoted ${found.nodeId} to MRU head in O(1).`)]);
}

export function generateLruPutTrace(current: LruSnapshot, rawKey: string, rawVal: string): TraceResult<LruSnapshot> {
  const key = rawKey.trim();
  if (!key) return wrapLru('LRU Put', [makeStep(0, { ...current, activeKey: null, evictedKey: null, lastOutcome: 'error', op: 'put', statusMessage: 'Key cannot be blank.' }, 'Key cannot be blank.')]);
  const value = rawVal.trim() || 'cached';
  const s0 = makeStep(0, { ...current, activeKey: key, evictedKey: null, lastOutcome: null, op: 'put', statusMessage: null }, `Check Hash Map for "${key}" before put("${key}", "${value}").`);
  const existing = current.order.find((n) => n.key === key);
  if (existing) {
    const updatedNode: LruEntry = { ...existing, value };
    const promoted = [updatedNode, ...current.order.filter((n) => n.key !== key)];
    return wrapLru('LRU Put', [s0, makeStep(1, { ...current, order: promoted, activeKey: key, evictedKey: null, lastOutcome: 'updated', op: 'put', statusMessage: null }, `Updated "${key}" → "${value}" in place and promoted ${existing.nodeId} to MRU head (no eviction).`)]);
  }
  const steps: TraceStep<LruSnapshot>[] = [s0];
  let baseOrder = [...current.order];
  let evictions = current.evictions;
  let evictedKey: string | null = null;
  if (baseOrder.length >= current.capacity) {
    const tail = baseOrder[baseOrder.length - 1];
    evictedKey = tail.key;
    evictions += 1;
    baseOrder = baseOrder.slice(0, -1);
    steps.push(makeStep(1, { ...current, order: baseOrder, activeKey: key, evictedKey, lastOutcome: 'evicted', evictions, op: 'put', statusMessage: null }, `Cache full (${current.capacity}/${current.capacity}): evicted LRU tail "${tail.key}" (${tail.nodeId}) from DLL & Map.`));
  }
  const node: LruEntry = { key, value, nodeId: nextNodeId(baseOrder) };
  const inserted = [node, ...baseOrder];
  const outcome: LruOutcome = evictedKey ? 'evicted' : 'inserted';
  steps.push(makeStep(steps.length, { ...current, order: inserted, activeKey: key, evictedKey, lastOutcome: outcome, evictions, op: 'put', statusMessage: null }, `Inserted "${key}" → "${value}" (${node.nodeId}) at MRU head & stored pointer in Hash Map.`));
  return wrapLru('LRU Put', steps);
}

export function generateLruScenarioTrace(scenario: LruScenario): TraceResult<LruSnapshot> {
  let state = createEmptyLruState(scenario.capacity);
  const steps: TraceStep<LruSnapshot>[] = [makeStep(0, state, `Initialized empty LRU Cache (capacity = ${state.capacity}).`)];
  for (const item of scenario.initialOps) {
    const sub = item.op === 'get' ? generateLruGetTrace(state, item.key) : generateLruPutTrace(state, item.key, item.value ?? 'cached');
    const finalStep = sub.steps[sub.steps.length - 1];
    state = finalStep.state;
    steps.push(makeStep(steps.length, state, finalStep.description));
  }
  return wrapLru(`LRU Cache (${scenario.label})`, steps);
}
