import type { TraceResult, TraceStep } from './trace';

export const MAX_KV_TOKENS = 10;
export const KV_DIM = 3;

export type KvPhase = 'prefill' | 'lookup' | 'compute' | 'append';

export interface KvScenario {
  readonly id: string;
  readonly label: string;
  readonly summary: string;
  readonly promptTokens: readonly string[];
  readonly decodeTokens: readonly string[];
}

export interface KvWorkEntry {
  readonly label: string;
  readonly isPrefill: boolean;
  readonly cachedStepOps: number;
  readonly uncachedStepOps: number;
  readonly completed: boolean;
}

export interface KvCacheSnapshot {
  readonly phase: KvPhase;
  readonly useCache: boolean;
  readonly promptCount: number;
  readonly totalPlannedTokens: number;
  readonly cachedTokens: readonly string[];
  readonly activeToken: string | null;
  readonly activeDecodeIndex: number | null;
  readonly kCache: readonly (readonly number[])[];
  readonly vCache: readonly (readonly number[])[];
  readonly activeQ: readonly number[] | null;
  readonly activeK: readonly number[] | null;
  readonly activeV: readonly number[] | null;
  readonly attnWeights: readonly number[];
  readonly outputVec: readonly number[] | null;
  readonly workHistory: readonly KvWorkEntry[];
  readonly stepOps: number;
  readonly cachedOps: number;
  readonly uncachedOps: number;
  readonly savedPercent: number;
}

export const KV_SCENARIOS: readonly KvScenario[] = [
  {
    id: 'story-decode',
    label: 'Short Generation (8 tokens)',
    summary: '3-token prefill + 5 decoded tokens — watch cached K/V reuse avoid recomputation',
    promptTokens: ['Once', 'upon', 'a'],
    decodeTokens: ['time', 'a', 'small', 'robot', 'woke'],
  },
  {
    id: 'code-decode',
    label: 'Code Streaming (9 tokens)',
    summary: '3-token code prompt + 6 streamed tokens showing O(n) vs O(n²) work gap widen',
    promptTokens: ['def', 'fib', '(n):'],
    decodeTokens: ['if', 'n', '<=', '1:', 'return', 'n'],
  },
];

function tokenVec(token: string, pos: number, salt: number): number[] {
  let h = (pos + 1) * 31 + salt * 97;
  for (let i = 0; i < token.length; i += 1) {
    h = (h * 33 + token.charCodeAt(i)) % 997;
  }
  return Array.from({ length: KV_DIM }, (_, d) => {
    const raw = (((h + (d + 1) * 131 + salt * 53) % 89) + 10) / 100;
    return Number(raw.toFixed(2));
  });
}

function computeDecodeAttention(
  qNew: readonly number[],
  kRows: readonly (readonly number[])[],
  vRows: readonly (readonly number[])[],
): { weights: number[]; output: number[] } {
  const scale = Math.sqrt(KV_DIM);
  const scores = kRows.map(
    (kRow) => qNew.reduce((sum, val, d) => sum + val * kRow[d], 0) / scale,
  );
  const maxVal = Math.max(...scores);
  const exps = scores.map((s) => Math.exp(s - maxVal));
  const denom = exps.reduce((a, b) => a + b, 0);
  const weights = exps.map((e) => Number((e / denom).toFixed(2)));
  const output = Array.from({ length: KV_DIM }, (_, d) =>
    Number(vRows.reduce((sum, vRow, i) => sum + (exps[i] / denom) * vRow[d], 0).toFixed(2)),
  );
  return { weights, output };
}

function makeStep(index: number, description: string, state: KvCacheSnapshot): TraceStep<KvCacheSnapshot> {
  return {
    index,
    description,
    state: {
      ...state,
      cachedTokens: [...state.cachedTokens],
      kCache: state.kCache.map((r) => [...r]),
      vCache: state.vCache.map((r) => [...r]),
      activeQ: state.activeQ ? [...state.activeQ] : null,
      activeK: state.activeK ? [...state.activeK] : null,
      activeV: state.activeV ? [...state.activeV] : null,
      attnWeights: [...state.attnWeights],
      outputVec: state.outputVec ? [...state.outputVec] : null,
      workHistory: state.workHistory.map((e) => ({ ...e })),
    },
  };
}

export function generateKvCacheTrace(scenario: KvScenario, useCache: boolean): TraceResult<KvCacheSnapshot> {
  const prompt = scenario.promptTokens.slice(0, MAX_KV_TOKENS);
  const decode = scenario.decodeTokens.slice(0, Math.max(0, MAX_KV_TOKENS - prompt.length));
  const totalPlannedTokens = prompt.length + decode.length;

  if (prompt.length === 0 && decode.length === 0) {
    return {
      algorithm: useCache ? 'KV Cache (ON)' : 'No KV Cache (OFF)',
      complexity: { time: useCache ? 'O(n) decode' : 'O(n²) decode', space: useCache ? 'O(n · d)' : 'O(1)' },
      steps: [
        makeStep(0, 'No tokens to decode yet.', {
          phase: 'prefill',
          useCache,
          promptCount: 0,
          totalPlannedTokens: 0,
          cachedTokens: [],
          activeToken: null,
          activeDecodeIndex: null,
          kCache: [],
          vCache: [],
          activeQ: null,
          activeK: null,
          activeV: null,
          attnWeights: [],
          outputVec: null,
          workHistory: [],
          stepOps: 0,
          cachedOps: 0,
          uncachedOps: 0,
          savedPercent: 0,
        }),
      ],
    };
  }

  const allTokens = [...prompt, ...decode];
  const allQ = allTokens.map((t, i) => tokenVec(t, i, 1));
  const allK = allTokens.map((t, i) => tokenVec(t, i, 2));
  const allV = allTokens.map((t, i) => tokenVec(t, i, 3));

  const buildHistory = (completedDecodeCount: number): KvWorkEntry[] => [
    {
      label: `Prefill (${prompt.length})`,
      isPrefill: true,
      cachedStepOps: prompt.length,
      uncachedStepOps: prompt.length,
      completed: true,
    },
    ...decode.map((tok, i) => ({
      label: tok,
      isPrefill: false,
      cachedStepOps: 1,
      uncachedStepOps: prompt.length + i + 1,
      completed: i < completedDecodeCount,
    })),
  ];

  let cachedOps = prompt.length;
  let uncachedOps = prompt.length;
  let seen = [...prompt];
  let prevWeights: number[] = [];
  let prevOutput: number[] | null = null;
  const steps: TraceStep<KvCacheSnapshot>[] = [
    makeStep(0, `Prefill: computed K, V for ${prompt.length} prompt token(s) in parallel.`, {
      phase: 'prefill',
      useCache,
      promptCount: prompt.length,
      totalPlannedTokens,
      cachedTokens: seen,
      activeToken: null,
      activeDecodeIndex: null,
      kCache: allK.slice(0, prompt.length),
      vCache: allV.slice(0, prompt.length),
      activeQ: null,
      activeK: null,
      activeV: null,
      attnWeights: [],
      outputVec: null,
      workHistory: buildHistory(0),
      stepOps: prompt.length,
      cachedOps,
      uncachedOps,
      savedPercent: 0,
    }),
  ];

  decode.forEach((tok, dIdx) => {
    const pos = prompt.length + dIdx;
    const nextLen = seen.length + 1;
    cachedOps += 1;
    uncachedOps += nextLen;
    const stepOps = useCache ? 1 : nextLen;
    const savedPercent = uncachedOps > 0 ? Math.round(((uncachedOps - cachedOps) / uncachedOps) * 100) : 0;
    const nextSeen = [...seen, tok];
    const nextK = allK.slice(0, nextLen);
    const nextV = allV.slice(0, nextLen);
    const { weights: attnWeights, output: outputVec } = computeDecodeAttention(allQ[pos], nextK, nextV);
    if (useCache) {
      steps.push(makeStep(steps.length, `1/2 Project new token "${tok}" → q_new, k_new, v_new (1 projection, reusing ${seen.length} cached K/V slots).`, {
        phase: 'lookup',
        useCache,
        promptCount: prompt.length,
        totalPlannedTokens,
        cachedTokens: seen,
        activeToken: tok,
        activeDecodeIndex: dIdx,
        kCache: allK.slice(0, seen.length),
        vCache: allV.slice(0, seen.length),
        activeQ: allQ[pos],
        activeK: allK[pos],
        activeV: allV[pos],
        attnWeights: prevWeights,
        outputVec: prevOutput,
        workHistory: buildHistory(dIdx + 1),
        stepOps: 1,
        cachedOps,
        uncachedOps,
        savedPercent,
      }));
      steps.push(makeStep(steps.length, `2/2 Append k_new/v_new for "${tok}" → q_new attends over all ${nextLen} K/V slots to build out_new (${cachedOps} vs ${uncachedOps} uncached, ${savedPercent}% saved).`, {
        phase: 'append',
        useCache,
        promptCount: prompt.length,
        totalPlannedTokens,
        cachedTokens: nextSeen,
        activeToken: tok,
        activeDecodeIndex: dIdx,
        kCache: nextK,
        vCache: nextV,
        activeQ: allQ[pos],
        activeK: allK[pos],
        activeV: allV[pos],
        attnWeights,
        outputVec,
        workHistory: buildHistory(dIdx + 1),
        stepOps,
        cachedOps,
        uncachedOps,
        savedPercent,
      }));
    } else {
      steps.push(makeStep(steps.length, `Decode "${tok}" (no cache): recomputed K/V for ALL ${nextLen} tokens from scratch (total ${uncachedOps} projections).`, {
        phase: 'compute',
        useCache,
        promptCount: prompt.length,
        totalPlannedTokens,
        cachedTokens: nextSeen,
        activeToken: tok,
        activeDecodeIndex: dIdx,
        kCache: nextK,
        vCache: nextV,
        activeQ: allQ[pos],
        activeK: allK[pos],
        activeV: allV[pos],
        attnWeights,
        outputVec,
        workHistory: buildHistory(dIdx + 1),
        stepOps,
        cachedOps,
        uncachedOps,
        savedPercent,
      }));
    }
    seen = nextSeen;
    prevWeights = attnWeights;
    prevOutput = outputVec;
  });

  return {
    algorithm: useCache ? 'KV Cache (ON)' : 'No KV Cache (OFF)',
    complexity: { time: useCache ? 'O(n) decode' : 'O(n²) decode', space: useCache ? 'O(n · d)' : 'O(1)' },
    steps,
  };
}
