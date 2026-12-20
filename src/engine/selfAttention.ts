import type { TraceResult, TraceStep } from './trace';

export type Matrix = readonly (readonly number[])[];
export type AttentionPhase = 'qkv' | 'scores' | 'mask' | 'softmax' | 'output';

export interface AttentionScenario {
  readonly id: string;
  readonly label: string;
  readonly summary: string;
  readonly tokens: readonly string[];
  readonly embeddings: Matrix;
  readonly wq: Matrix;
  readonly wk: Matrix;
  readonly wv: Matrix;
}

export interface SelfAttentionSnapshot {
  readonly tokens: readonly string[];
  readonly causalMask: boolean;
  readonly phase: AttentionPhase;
  readonly dk: number;
  readonly q: Matrix;
  readonly k: Matrix;
  readonly v: Matrix;
  readonly scores: Matrix;
  readonly weights: Matrix;
  readonly output: Matrix;
  readonly activeRow: number | null;
  readonly activeCol: number | null;
}

export const ATTENTION_SCENARIOS: readonly AttentionScenario[] = [
  {
    id: 'cat-sat',
    label: 'The cat sat',
    summary: 'Tiny 4-token sentence (d=3) showing causal next-token vs bidirectional attention',
    tokens: ['The', 'cat', 'sat', 'down'],
    embeddings: [
      [0.2, 0.9, 0.1],
      [0.9, 0.2, 0.6],
      [0.4, 0.7, 0.8],
      [0.6, 0.3, 0.9],
    ],
    wq: [[0.8, 0.1, 0.2], [0.2, 0.7, 0.1], [0.1, 0.3, 0.9]],
    wk: [[0.7, 0.2, 0.1], [0.1, 0.8, 0.2], [0.2, 0.2, 0.8]],
    wv: [[0.5, 0.1, 0.4], [0.2, 0.9, 0.1], [0.3, 0.2, 0.7]],
  },
  {
    id: 'coref',
    label: 'She won it',
    summary: 'Coreference sentence highlighting how a pronoun attends back to its noun',
    tokens: ['Maya', 'won', 'because', 'she'],
    embeddings: [
      [0.9, 0.6, 0.2],
      [0.3, 0.9, 0.5],
      [0.2, 0.3, 0.8],
      [0.85, 0.55, 0.25],
    ],
    wq: [[0.9, 0.1, 0.0], [0.0, 0.8, 0.2], [0.1, 0.2, 0.7]],
    wk: [[0.9, 0.0, 0.1], [0.1, 0.8, 0.1], [0.0, 0.2, 0.8]],
    wv: [[0.6, 0.3, 0.1], [0.1, 0.7, 0.2], [0.2, 0.1, 0.8]],
  },
];

const cloneMat = (m: Matrix): number[][] => m.map((row) => [...row]);

function matMul(a: Matrix, b: Matrix): number[][] {
  const cols = b[0].length;
  return a.map((row) =>
    Array.from({ length: cols }, (_, c) => row.reduce((sum, val, k) => sum + val * b[k][c], 0)),
  );
}

export function rowSoftmax(row: readonly number[]): number[] {
  const finite = row.filter((v) => Number.isFinite(v));
  if (finite.length === 0) return row.map(() => 0);
  const maxVal = Math.max(...finite);
  const exps = row.map((v) => (Number.isFinite(v) ? Math.exp(v - maxVal) : 0));
  const sum = exps.reduce((a, b) => a + b, 0);
  return sum === 0 ? row.map(() => 0) : exps.map((e) => e / sum);
}

function makeStep(
  index: number,
  description: string,
  state: SelfAttentionSnapshot,
): TraceStep<SelfAttentionSnapshot> {
  return {
    index,
    description,
    state: {
      tokens: [...state.tokens],
      causalMask: state.causalMask,
      phase: state.phase,
      dk: state.dk,
      q: cloneMat(state.q),
      k: cloneMat(state.k),
      v: cloneMat(state.v),
      scores: cloneMat(state.scores),
      weights: cloneMat(state.weights),
      output: cloneMat(state.output),
      activeRow: state.activeRow,
      activeCol: state.activeCol,
    },
  };
}

export function generateSelfAttentionTrace(
  scenario: AttentionScenario,
  causalMask: boolean,
): TraceResult<SelfAttentionSnapshot> {
  const q = matMul(scenario.embeddings, scenario.wq);
  const k = matMul(scenario.embeddings, scenario.wk);
  const v = matMul(scenario.embeddings, scenario.wv);
  const dk = k[0]?.length ?? 0;
  const dv = v[0]?.length ?? 0;
  const scale = Math.sqrt(Math.max(1, dk));
  const n = scenario.tokens.length;
  const empty = Array.from({ length: n }, () => Array.from({ length: n }, () => 0));
  const emptyOut = Array.from({ length: n }, () => Array.from({ length: dv }, () => 0));
  const zeroVec = Array.from({ length: dk }, () => 0);

  const rawScores = q.map((qRow) =>
    k.map((kRow) => qRow.reduce((sum, val, d) => sum + val * kRow[d], 0) / scale),
  );
  const maskedScores = rawScores.map((row, i) =>
    row.map((val, j) => (causalMask && j > i ? -Infinity : val)),
  );
  const weights = maskedScores.map((row) => rowSoftmax(row));
  const output = matMul(weights, v);

  const base = { tokens: scenario.tokens, causalMask, dk, q, k, v };
  const steps: TraceStep<SelfAttentionSnapshot>[] = [];
  const push = (desc: string, s: Omit<SelfAttentionSnapshot, 'tokens' | 'causalMask' | 'dk' | 'q' | 'k' | 'v'>, override?: Partial<Pick<SelfAttentionSnapshot, 'q' | 'k' | 'v'>>) => {
    steps.push(makeStep(steps.length, desc, { ...base, ...override, ...s }));
  };

  push(`1/3 Project token embeddings into Queries (Q = X · Wq).`, { phase: 'qkv', scores: empty, weights: empty, output: emptyOut, activeRow: null, activeCol: null }, { k: Array.from({ length: n }, () => zeroVec), v: Array.from({ length: n }, () => Array.from({ length: dv }, () => 0)) });
  push(`2/3 Project token embeddings into Keys (K = X · Wk).`, { phase: 'qkv', scores: empty, weights: empty, output: emptyOut, activeRow: null, activeCol: null }, { v: Array.from({ length: n }, () => Array.from({ length: dv }, () => 0)) });
  push(`3/3 Project token embeddings into Values (V = X · Wv).`, { phase: 'qkv', scores: empty, weights: empty, output: emptyOut, activeRow: null, activeCol: null });

  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) {
      const partialScores = rawScores.map((row, i) =>
        row.map((val, j) => (i < r || (i === r && j <= c) ? val : 0)),
      );
      const qTok = scenario.tokens[r];
      const kTok = scenario.tokens[c];
      const dot = rawScores[r][c];
      push(`score[${qTok}, ${kTok}] = dot(Q[${r}], K[${c}]) / √${dk} = ${dot.toFixed(2)}.`, { phase: 'scores', scores: partialScores, weights: empty, output: emptyOut, activeRow: r, activeCol: c });
    }
  }

  push(causalMask ? 'Apply causal mask: set future positions (j > i) to -∞ so tokens only attend left.' : 'Bidirectional mode: no causal mask applied (all tokens visible).', { phase: 'mask', scores: maskedScores, weights: empty, output: emptyOut, activeRow: null, activeCol: null });

  for (let r = 0; r < n; r += 1) {
    const partialWeights = weights.map((row, i) => (i <= r ? row : empty[i]));
    push(`Softmax row "${scenario.tokens[r]}": normalize scores into weights summing to 1.00.`, { phase: 'softmax', scores: maskedScores, weights: partialWeights, output: emptyOut, activeRow: r, activeCol: null });
  }

  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < dv; c += 1) {
      const partialOut = output.map((row, i) =>
        row.map((val, j) => (i < r || (i === r && j <= c) ? val : 0)),
      );
      const tok = scenario.tokens[r];
      const outVal = output[r][c];
      push(`Output[${tok}, d${c}] = weights[${r}] · V[:, d${c}] = ${outVal.toFixed(2)}.`, { phase: 'output', scores: maskedScores, weights, output: partialOut, activeRow: r, activeCol: c });
    }
  }

  return { algorithm: 'Self-Attention (Q, K, V)', complexity: { time: 'O(n² · d)', space: 'O(n²)' }, steps };
}
