import type { DpProblem, DpSnapshot } from './dp';
import type { HashMode, HashSnapshot } from './hashing';
import type { SortingAlgorithm, SortingSnapshot } from './sorting';

export interface CodeLine {
  readonly id: string;
  readonly text: string;
  readonly blankHint?: string;
}

export interface CodeTemplate {
  readonly title: string;
  readonly useCase: string;
  readonly lines: readonly CodeLine[];
}

export const SORTING_CODE: Readonly<Record<SortingAlgorithm, CodeTemplate>> = {
  quicksort: {
    title: 'partition(latencies, low, high)',
    useCase: 'In-memory search/telemetry ranking',
    lines: [
      { id: 'pivot', text: 'const pivot = arr[high]; let i = low;' },
      { id: 'loop', text: 'for (let j = low; j < high; j++) {' },
      { id: 'compare', text: '  if (arr[j] <= pivot) {', blankHint: 'Compare arr[j] against pivot' },
      { id: 'swap', text: '    swap(arr, i, j); i++;', blankHint: 'Move smaller item into left partition & advance i' },
      { id: 'endloop', text: '  }\n}' },
      { id: 'place', text: 'swap(arr, i, high); return i; // pivot in final slot', blankHint: 'Place pivot at partition boundary i' },
    ],
  },
  mergesort: {
    title: 'mergeSortedShards(arr, left, mid, right)',
    useCase: 'Stable log merge / external disk sort',
    lines: [
      { id: 'split', text: 'const L = arr.slice(left, mid + 1), R = arr.slice(mid + 1, right + 1);' },
      { id: 'compare', text: 'while (li < L.length && ri < R.length) {', blankHint: 'Loop while both halves have unread items' },
      { id: 'write', text: '  arr[w++] = (L[li] <= R[ri]) ? L[li++] : R[ri++];', blankHint: 'Pick smaller front element (<= keeps sort stable)' },
      { id: 'close', text: '}' },
      { id: 'drain', text: 'copyRemaining(L, li, arr, w); copyRemaining(R, ri, arr, w);', blankHint: 'Drain whichever half still has items' },
    ],
  },
};

export const HASHING_CODE: Readonly<Record<HashMode, CodeTemplate>> = {
  chaining: {
    title: 'GatewayCache (Separate Chaining)',
    useCase: 'Redis-like bucketed KV store / URL shortener',
    lines: [
      { id: 'hash', text: 'const idx = hash(key) % buckets.length;' },
      { id: 'lookup', text: 'const chain = buckets[idx]; // find or update key in bucket list', blankHint: 'Locate bucket chain & scan for matching key' },
      { id: 'mutate', text: 'upsertOrRemove(chain, key, value);', blankHint: 'Append new entry, update duplicate, or splice on delete' },
      { id: 'rehash', text: 'if (size / buckets.length > 0.75) resizeAndRehash(buckets.length * 2);', blankHint: 'Check load factor > 0.75 and rehash into 2x buckets' },
    ],
  },
  probing: {
    title: 'GatewayCache (Linear Probing)',
    useCase: 'Cache-friendly open-addressed DNS / session table',
    lines: [
      { id: 'hash', text: 'let idx = hash(key) % slots.length;' },
      { id: 'probe', text: 'while (slots[idx].occupied || slots[idx].tombstone) idx = (idx + 1) % cap;', blankHint: 'Probe forward past occupied slots and tombstones' },
      { id: 'delete', text: 'onDelete: slots[found] = TOMBSTONE; // keep probe chain intact', blankHint: 'Mark deleted slot TOMBSTONE instead of empty' },
      { id: 'rehash', text: 'if (size / slots.length > 0.75) resizeAndRehash(slots.length * 2);', blankHint: 'Double capacity and re-insert live entries only' },
    ],
  },
};

export const DP_CODE: Readonly<Record<DpProblem, CodeTemplate>> = {
  knapsack: {
    title: 'packServices(items, budget)',
    useCase: 'Cloud container RAM bin-packing / sprint planning',
    lines: [
      { id: 'init', text: 'const dp = zeros(items.length + 1, budget + 1);' },
      { id: 'skip', text: 'if (item.weight > w) dp[i][w] = dp[i - 1][w];', blankHint: 'Carry forward value above when item exceeds budget w' },
      { id: 'take', text: 'else dp[i][w] = Math.max(dp[i - 1][w], item.value + dp[i - 1][w - item.weight]);', blankHint: 'Choose max(skip item, take item + remaining budget)' },
      { id: 'backtrack', text: 'backtrack: if (dp[r][w] !== dp[r - 1][w]) chosen.push(items[r - 1]);', blankHint: 'Trace from dp[n][W] back to (0,0) to recover chosen items' },
    ],
  },
  lcs: {
    title: 'computeDiffLCS(seqA, seqB)',
    useCase: 'git diff / DNA sequence alignment',
    lines: [
      { id: 'init', text: 'const dp = zeros(seqA.length + 1, seqB.length + 1);' },
      { id: 'match', text: 'if (seqA[i - 1] === seqB[j - 1]) dp[i][j] = 1 + dp[i - 1][j - 1];', blankHint: 'Extend diagonal subproblem by 1 on character match' },
      { id: 'mismatch', text: 'else dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);', blankHint: 'Carry best subsequence from up or left on mismatch' },
      { id: 'backtrack', text: 'backtrack: match → step diagonal & emit char; else step max(up, left);', blankHint: 'Reconstruct common subsequence from dp[m][n]' },
    ],
  },
};

export function activeSortingLine(algorithm: SortingAlgorithm, state: SortingSnapshot, description: string): string | null {
  if (algorithm === 'quicksort') {
    if (description.startsWith('Place pivot') || description.startsWith('Pivot')) return 'place';
    if (state.swapIndices.length > 0) return 'swap';
    if (state.activeIndices.length > 0) return 'compare';
    if (state.pivotIndex !== null) return 'pivot';
    return null;
  }
  if (description.startsWith('Merge sorted')) return 'split';
  if (description.startsWith('Copy remaining')) return 'drain';
  if (state.swapIndices.length > 0) return 'write';
  if (state.activeIndices.length > 0) return 'compare';
  return null;
}

export function activeHashingLine(mode: HashMode, state: HashSnapshot, description: string): string | null {
  if (state.rehashing) return 'rehash';
  if (description.startsWith('Compute')) return 'hash';
  if (mode === 'probing') {
    if (description.startsWith('Deleted')) return 'delete';
    if (description.startsWith('Probe from') || state.probedBuckets.length > 0) return 'probe';
    return null;
  }
  if (description.startsWith('Inspect bucket') || description.startsWith('Found') || description.includes('not found')) return 'lookup';
  if (state.activeBucket !== null) return 'mutate';
  return null;
}

export function activeDpLine(problem: DpProblem, state: DpSnapshot): string | null {
  if (state.phase === 'init') return 'init';
  if (state.phase === 'backtrack' || state.phase === 'done') return 'backtrack';
  if (problem === 'knapsack') return state.dependsOn.length > 1 ? 'take' : 'skip';
  return state.dependsOn.length === 1 ? 'match' : 'mismatch';
}
