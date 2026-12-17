import type { TraceResult, TraceStep } from './trace';

export type DpProblem = 'knapsack' | 'lcs';
export type DpCoord = readonly [number, number];
export interface KnapsackItem { readonly name: string; readonly weight: number; readonly value: number }
export interface DpSnapshot {
  readonly rowLabels: readonly string[];
  readonly colLabels: readonly string[];
  readonly table: readonly (readonly number[])[];
  readonly activeCell: DpCoord | null;
  readonly dependsOn: readonly DpCoord[];
  readonly backtrackPath: readonly DpCoord[];
  readonly phase: 'init' | 'fill' | 'backtrack' | 'done';
  readonly recurrence: string;
  readonly optimalValue: number;
  readonly solutionSummary: string;
}
export type DpValidation = { readonly ok: true } | { readonly ok: false; readonly error: string };

export const DEFAULT_KNAPSACK_ITEMS: readonly KnapsackItem[] = [
  { name: 'Gem', weight: 2, value: 3 },
  { name: 'Coin', weight: 3, value: 4 },
  { name: 'Crown', weight: 4, value: 5 },
  { name: 'Relic', weight: 5, value: 8 },
];

export interface KnapsackScenario {
  readonly id: string;
  readonly label: string;
  readonly unit: string;
  readonly capacity: number;
  readonly summary: string;
  readonly items: readonly KnapsackItem[];
}

export const KNAPSACK_SCENARIOS: readonly KnapsackScenario[] = [
  {
    id: 'classic',
    label: 'Classic Vault',
    unit: 'wt',
    capacity: 7,
    summary: 'Pick highest-value treasures within backpack weight limit.',
    items: DEFAULT_KNAPSACK_ITEMS,
  },
  {
    id: 'cloud',
    label: 'Cloud Containers (RAM)',
    unit: 'GB',
    capacity: 8,
    summary: 'Bin-pack highest-impact microservices onto an 8 GB server node without exceeding memory.',
    items: [
      { name: 'Auth', weight: 2, value: 4 },
      { name: 'Search', weight: 3, value: 6 },
      { name: 'Metrics', weight: 4, value: 7 },
      { name: 'ML-Rank', weight: 5, value: 10 },
    ],
  },
  {
    id: 'sprint',
    label: 'Sprint Planning',
    unit: 'pt',
    capacity: 7,
    summary: 'Select highest-impact roadmap features fitting inside a 7-story-point sprint.',
    items: [
      { name: 'SSO', weight: 2, value: 5 },
      { name: 'Cache', weight: 3, value: 6 },
      { name: 'Alerts', weight: 4, value: 7 },
      { name: 'Billing', weight: 5, value: 11 },
    ],
  },
];

export const LCS_SCENARIOS: readonly { readonly id: string; readonly label: string; readonly a: string; readonly b: string; readonly summary: string }[] = [
  { id: 'classic', label: 'Classic', a: 'ABCBDAB', b: 'BDCABA', summary: 'Standard textbook subsequence matching.' },
  { id: 'dna', label: 'DNA Alignment', a: 'AGCTTAGC', b: 'GCTAGTC', summary: 'Bioinformatics: find the longest conserved nucleotide sequence across two DNA strands.' },
  { id: 'diff', label: 'Spell / Git Diff', a: 'ALGORITHM', b: 'ALTRUISM', summary: 'Diff engines (like git diff) compute LCS to find unchanged tokens between two versions.' },
];

export const validateLcsInput = (a: string, b: string): DpValidation =>
  a.length > 10 || b.length > 10 ? { ok: false, error: 'Each LCS string must be at most 10 characters.' } : { ok: true };

export function validateKnapsackInput(items: readonly KnapsackItem[], capacity: number): DpValidation {
  if (!Number.isInteger(capacity) || capacity < 0 || capacity > 12) return { ok: false, error: 'Capacity must be an integer between 0 and 12.' };
  if (items.length > 6) return { ok: false, error: 'Knapsack supports at most 6 items.' };
  for (const item of items) {
    if (!Number.isInteger(item.weight) || item.weight < 1 || !Number.isInteger(item.value) || item.value < 0) {
      return { ok: false, error: 'Item weights must be >= 1 and values must be >= 0.' };
    }
  }
  return { ok: true };
}

interface DpCtx { rowLabels: string[]; colLabels: string[]; grid: number[][]; backtrack: DpCoord[]; steps: TraceStep<DpSnapshot>[] }

function pushDpStep(ctx: DpCtx, description: string, meta: Partial<Omit<DpSnapshot, 'rowLabels' | 'colLabels' | 'table'>>): void {
  const rows = ctx.grid.length;
  const cols = ctx.grid[0]?.length ?? 0;
  const opt = rows > 0 && cols > 0 ? ctx.grid[rows - 1][cols - 1] : 0;
  ctx.steps.push({
    index: ctx.steps.length,
    description,
    state: {
      rowLabels: ctx.rowLabels, colLabels: ctx.colLabels, table: ctx.grid.map((row) => [...row]),
      activeCell: meta.activeCell ?? null, dependsOn: meta.dependsOn ?? [], backtrackPath: [...ctx.backtrack],
      phase: meta.phase ?? 'fill', recurrence: meta.recurrence ?? '', optimalValue: meta.optimalValue ?? opt, solutionSummary: meta.solutionSummary ?? '',
    },
  });
}

function fillKnapsackCell(ctx: DpCtx, item: KnapsackItem, i: number, w: number): void {
  const skip = ctx.grid[i - 1][w];
  if (item.weight > w) {
    ctx.grid[i][w] = skip;
    pushDpStep(ctx, `Cell (${i},${w}): ${item.name} weight ${item.weight} > ${w}, carry skip=${skip}`, {
      activeCell: [i, w], dependsOn: [[i - 1, w]], recurrence: `wt(${item.weight}) > ${w} → dp[${i}][${w}] = dp[${i - 1}][${w}] = ${skip}`,
    });
    return;
  }
  const take = item.value + ctx.grid[i - 1][w - item.weight];
  ctx.grid[i][w] = Math.max(skip, take);
  pushDpStep(ctx, `Cell (${i},${w}) for ${item.name}: max(skip ${skip}, take ${take}) = ${ctx.grid[i][w]}`, {
    activeCell: [i, w], dependsOn: [[i - 1, w], [i - 1, w - item.weight]],
    recurrence: `dp[${i}][${w}] = max(dp[${i - 1}][${w}]=${skip}, ${item.value} + dp[${i - 1}][${w - item.weight}]=${take}) = ${ctx.grid[i][w]}`,
  });
}

function backtrackKnapsack(ctx: DpCtx, items: readonly KnapsackItem[], capacity: number): string {
  const chosen: string[] = [];
  let r = items.length;
  let w = capacity;
  while (r > 0 && w >= 0) {
    ctx.backtrack.push([r, w]);
    const item = items[r - 1];
    if (ctx.grid[r][w] !== ctx.grid[r - 1][w]) {
      chosen.push(item.name);
      pushDpStep(ctx, `Backtrack (${r},${w}): took ${item.name} → jump to (${r - 1},${w - item.weight})`, {
        activeCell: [r, w], dependsOn: [[r - 1, w - item.weight]], phase: 'backtrack',
        recurrence: `dp[${r}][${w}] != dp[${r - 1}][${w}] → include ${item.name}`, solutionSummary: chosen.slice().reverse().join(', '),
      });
      w -= item.weight;
    } else {
      pushDpStep(ctx, `Backtrack (${r},${w}): skipped ${item.name} → move up to (${r - 1},${w})`, {
        activeCell: [r, w], dependsOn: [[r - 1, w]], phase: 'backtrack',
        recurrence: `dp[${r}][${w}] == dp[${r - 1}][${w}] → skip ${item.name}`, solutionSummary: chosen.slice().reverse().join(', '),
      });
    }
    r -= 1;
  }
  ctx.backtrack.push([0, Math.max(0, w)]);
  return chosen.reverse().join(', ') || 'None';
}

export function generateKnapsackTrace(items: readonly KnapsackItem[], capacity: number): TraceResult<DpSnapshot> {
  const cap = Math.max(0, Math.min(12, Math.floor(capacity)));
  const ctx: DpCtx = {
    rowLabels: ['∅', ...items.map((it) => `${it.name} (${it.weight}w,${it.value}v)`)],
    colLabels: Array.from({ length: cap + 1 }, (_, w) => `w=${w}`),
    grid: Array.from({ length: items.length + 1 }, () => Array<number>(cap + 1).fill(0)),
    backtrack: [], steps: [],
  };
  pushDpStep(ctx, `Initialize ${items.length + 1}×${cap + 1} Knapsack table with base cases = 0.`, {
    phase: 'init', recurrence: 'dp[i][w] = max(dp[i-1][w], val[i] + dp[i-1][w - wt[i]])', optimalValue: 0,
  });
  for (let i = 1; i <= items.length; i += 1) {
    for (let w = 1; w <= cap; w += 1) fillKnapsackCell(ctx, items[i - 1], i, w);
  }
  const summary = cap === 0 || items.length === 0 ? 'None' : backtrackKnapsack(ctx, items, cap);
  const optimalValue = ctx.grid[items.length][cap];
  pushDpStep(ctx, `Optimal Knapsack value = ${optimalValue} (Selected: ${summary}).`, { phase: 'done', recurrence: `Optimal value = ${optimalValue}`, optimalValue, solutionSummary: summary });
  return { algorithm: '0/1 Knapsack', complexity: { time: 'O(n · W)', space: 'O(n · W)' }, steps: ctx.steps };
}

function fillLcsCell(ctx: DpCtx, chA: string, chB: string, i: number, j: number): void {
  if (chA === chB) {
    ctx.grid[i][j] = ctx.grid[i - 1][j - 1] + 1;
    pushDpStep(ctx, `Cell (${i},${j}): '${chA}' == '${chB}' → 1 + dp[${i - 1}][${j - 1}] = ${ctx.grid[i][j]}`, {
      activeCell: [i, j], dependsOn: [[i - 1, j - 1]], recurrence: `'${chA}' == '${chB}' → 1 + ${ctx.grid[i - 1][j - 1]} = ${ctx.grid[i][j]}`,
    });
    return;
  }
  const up = ctx.grid[i - 1][j];
  const left = ctx.grid[i][j - 1];
  ctx.grid[i][j] = Math.max(up, left);
  pushDpStep(ctx, `Cell (${i},${j}): '${chA}' != '${chB}' → max(up ${up}, left ${left}) = ${ctx.grid[i][j]}`, {
    activeCell: [i, j], dependsOn: [[i - 1, j], [i, j - 1]], recurrence: `'${chA}' != '${chB}' → max(${up}, ${left}) = ${ctx.grid[i][j]}`,
  });
}

function backtrackLcs(ctx: DpCtx, a: string, b: string): string {
  const chars: string[] = [];
  let r = a.length;
  let c = b.length;
  while (r > 0 && c > 0) {
    ctx.backtrack.push([r, c]);
    if (a[r - 1] === b[c - 1]) {
      chars.push(a[r - 1]);
      pushDpStep(ctx, `Backtrack (${r},${c}): match '${a[r - 1]}' → diagonal to (${r - 1},${c - 1})`, {
        activeCell: [r, c], dependsOn: [[r - 1, c - 1]], phase: 'backtrack',
        recurrence: `a[${r - 1}] == b[${c - 1}] == '${a[r - 1]}' → keep '${a[r - 1]}'`, solutionSummary: chars.slice().reverse().join(''),
      });
      r -= 1; c -= 1;
    } else if (ctx.grid[r - 1][c] >= ctx.grid[r][c - 1]) {
      pushDpStep(ctx, `Backtrack (${r},${c}): move up to (${r - 1},${c})`, { activeCell: [r, c], dependsOn: [[r - 1, c]], phase: 'backtrack', recurrence: `dp[${r - 1}][${c}] >= dp[${r}][${c - 1}] → step up`, solutionSummary: chars.slice().reverse().join('') });
      r -= 1;
    } else {
      pushDpStep(ctx, `Backtrack (${r},${c}): move left to (${r},${c - 1})`, { activeCell: [r, c], dependsOn: [[r, c - 1]], phase: 'backtrack', recurrence: `dp[${r}][${c - 1}] > dp[${r - 1}][${c}] → step left`, solutionSummary: chars.slice().reverse().join('') });
      c -= 1;
    }
  }
  ctx.backtrack.push([r, c]);
  return chars.reverse().join('');
}

export function generateLcsTrace(a: string, b: string): TraceResult<DpSnapshot> {
  const s1 = a.slice(0, 10);
  const s2 = b.slice(0, 10);
  const ctx: DpCtx = {
    rowLabels: ['∅', ...s1.split('')], colLabels: ['∅', ...s2.split('')],
    grid: Array.from({ length: s1.length + 1 }, () => Array<number>(s2.length + 1).fill(0)),
    backtrack: [], steps: [],
  };
  pushDpStep(ctx, `Initialize ${s1.length + 1}×${s2.length + 1} LCS table for "${s1}" vs "${s2}".`, {
    phase: 'init', recurrence: 'if a[i]==b[j]: 1+dp[i-1][j-1] else max(dp[i-1][j], dp[i][j-1])', optimalValue: 0,
  });
  for (let i = 1; i <= s1.length; i += 1) {
    for (let j = 1; j <= s2.length; j += 1) fillLcsCell(ctx, s1[i - 1], s2[j - 1], i, j);
  }
  const subseq = s1.length === 0 || s2.length === 0 ? '' : backtrackLcs(ctx, s1, s2);
  const optimalValue = ctx.grid[s1.length][s2.length];
  pushDpStep(ctx, `LCS complete: length ${optimalValue}${subseq ? ` ("${subseq}")` : ''}.`, { phase: 'done', recurrence: `LCS = "${subseq}" (length ${optimalValue})`, optimalValue, solutionSummary: subseq });
  return { algorithm: 'Longest Common Subsequence', complexity: { time: 'O(m · n)', space: 'O(m · n)' }, steps: ctx.steps };
}
