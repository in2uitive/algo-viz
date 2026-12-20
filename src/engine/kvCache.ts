import type { TraceResult, TraceStep } from './trace';

export const MAX_KV_TOKENS = 10;

export type KvPhase = 'prefill' | 'lookup' | 'compute' | 'append';

export interface KvScenario {
  readonly id: string;
  readonly label: string;
  readonly summary: string;
  readonly promptTokens: readonly string[];
  readonly decodeTokens: readonly string[];
}

export interface KvCacheSnapshot {
  readonly phase: KvPhase;
  readonly useCache: boolean;
  readonly cachedTokens: readonly string[];
  readonly activeToken: string | null;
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

function makeStep(index: number, description: string, state: KvCacheSnapshot): TraceStep<KvCacheSnapshot> {
  return {
    index,
    description,
    state: {
      ...state,
      cachedTokens: [...state.cachedTokens],
    },
  };
}

export function generateKvCacheTrace(scenario: KvScenario, useCache: boolean): TraceResult<KvCacheSnapshot> {
  const prompt = scenario.promptTokens.slice(0, MAX_KV_TOKENS);
  const decode = scenario.decodeTokens.slice(0, Math.max(0, MAX_KV_TOKENS - prompt.length));

  if (prompt.length === 0 && decode.length === 0) {
    return {
      algorithm: useCache ? 'KV Cache (ON)' : 'No KV Cache (OFF)',
      complexity: { time: useCache ? 'O(n) decode' : 'O(n²) decode', space: useCache ? 'O(n · d)' : 'O(1)' },
      steps: [
        makeStep(0, 'No tokens to decode yet.', {
          phase: 'prefill', useCache, cachedTokens: [], activeToken: null, stepOps: 0, cachedOps: 0, uncachedOps: 0, savedPercent: 0,
        }),
      ],
    };
  }

  let cachedOps = prompt.length;
  let uncachedOps = prompt.length;
  let seen = [...prompt];
  const steps: TraceStep<KvCacheSnapshot>[] = [
    makeStep(0, `Prefill: computed K, V for ${prompt.length} prompt token(s) in parallel.`, {
      phase: 'prefill', useCache, cachedTokens: seen, activeToken: null, stepOps: prompt.length, cachedOps, uncachedOps, savedPercent: 0,
    }),
  ];

  decode.forEach((tok) => {
    const nextLen = seen.length + 1;
    cachedOps += 1;
    uncachedOps += nextLen;
    const stepOps = useCache ? 1 : nextLen;
    const savedPercent = uncachedOps > 0 ? Math.round(((uncachedOps - cachedOps) / uncachedOps) * 100) : 0;
    const nextSeen = [...seen, tok];
    if (useCache) {
      steps.push(makeStep(steps.length, `1/2 Project new token "${tok}" → k_new, v_new (1 projection, ignoring ${seen.length} cached tokens).`, {
        phase: 'lookup', useCache, cachedTokens: seen, activeToken: tok, stepOps: 1, cachedOps, uncachedOps, savedPercent,
      }));
      steps.push(makeStep(steps.length, `2/2 Reuse ${seen.length} cached K/V slot(s) + append "${tok}" (total ${cachedOps} vs ${uncachedOps} uncached, ${savedPercent}% saved).`, {
        phase: 'append', useCache, cachedTokens: nextSeen, activeToken: tok, stepOps, cachedOps, uncachedOps, savedPercent,
      }));
    } else {
      steps.push(makeStep(steps.length, `Decode "${tok}" (no cache): recomputed K/V for ALL ${nextLen} tokens from scratch (total ${uncachedOps} projections).`, {
        phase: 'compute', useCache, cachedTokens: nextSeen, activeToken: tok, stepOps, cachedOps, uncachedOps, savedPercent,
      }));
    }
    seen = nextSeen;
  });

  return {
    algorithm: useCache ? 'KV Cache (ON)' : 'No KV Cache (OFF)',
    complexity: { time: useCache ? 'O(n) decode' : 'O(n²) decode', space: useCache ? 'O(n · d)' : 'O(1)' },
    steps,
  };
}
