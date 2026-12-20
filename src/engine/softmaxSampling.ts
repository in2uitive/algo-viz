import type { TraceResult, TraceStep } from './trace';

export type SoftmaxPhase = 'logits' | 'temp' | 'topk' | 'topp' | 'softmax' | 'sample';

export interface TokenCandidate {
  readonly token: string;
  readonly logit: number;
}

export interface SoftmaxScenario {
  readonly id: string;
  readonly label: string;
  readonly summary: string;
  readonly prompt: string;
  readonly candidates: readonly TokenCandidate[];
}

export interface SoftmaxSnapshot {
  readonly phase: SoftmaxPhase;
  readonly temperature: number;
  readonly topK: number;
  readonly topP: number;
  readonly tokens: readonly string[];
  readonly rawLogits: readonly number[];
  readonly scaledLogits: readonly number[];
  readonly baseProbs: readonly number[];
  readonly keptMask: readonly boolean[];
  readonly finalProbs: readonly number[];
  readonly sampledToken: string | null;
  readonly sampleRoll: number;
}

export const SOFTMAX_SCENARIOS: readonly SoftmaxScenario[] = [
  {
    id: 'story-next',
    label: 'Creative Continuation',
    summary: 'Prompt: "The wizard opened the..." — close contenders show temperature & top-p trade-offs',
    prompt: 'The wizard opened the',
    candidates: [
      { token: 'door', logit: 3.4 },
      { token: 'book', logit: 3.1 },
      { token: 'portal', logit: 2.8 },
      { token: 'box', logit: 2.0 },
      { token: 'letter', logit: 1.5 },
      { token: 'map', logit: 0.9 },
      { token: 'cheese', logit: -0.6 },
    ],
  },
  {
    id: 'code-next',
    label: 'Code Completion',
    summary: 'Prompt: "def add(a, b): return" — peaked distribution favors greedy decoding',
    prompt: 'def add(a, b): return',
    candidates: [
      { token: 'a + b', logit: 5.2 },
      { token: 'sum', logit: 2.1 },
      { token: 'a', logit: 1.4 },
      { token: 'int', logit: 0.8 },
      { token: 'None', logit: 0.1 },
      { token: 'pass', logit: -0.8 },
      { token: '42', logit: -1.5 },
    ],
  },
];

function stableSoftmax(values: readonly number[]): number[] {
  const finite = values.filter((v) => Number.isFinite(v));
  if (finite.length === 0) return values.map(() => 0);
  const maxVal = Math.max(...finite);
  const exps = values.map((v) => (Number.isFinite(v) ? Math.exp(v - maxVal) : 0));
  const sum = exps.reduce((a, b) => a + b, 0);
  return sum === 0 ? values.map(() => 0) : exps.map((e) => e / sum);
}

export function sampleFromProbs(tokens: readonly string[], probs: readonly number[], r: number): string {
  let acc = 0;
  for (let i = 0; i < tokens.length; i += 1) {
    acc += probs[i];
    if (r <= acc && probs[i] > 0) return tokens[i];
  }
  const bestIdx = probs.reduce((best, p, i) => (p > probs[best] ? i : best), 0);
  return tokens[bestIdx] ?? '';
}

function makeStep(index: number, description: string, state: SoftmaxSnapshot): TraceStep<SoftmaxSnapshot> {
  return {
    index,
    description,
    state: {
      ...state,
      tokens: [...state.tokens],
      rawLogits: [...state.rawLogits],
      scaledLogits: [...state.scaledLogits],
      baseProbs: [...state.baseProbs],
      keptMask: [...state.keptMask],
      finalProbs: [...state.finalProbs],
    },
  };
}

export function generateSoftmaxSamplingTrace(
  scenario: SoftmaxScenario,
  temperature: number,
  topK: number,
  topP: number,
  sampleRoll: number,
): TraceResult<SoftmaxSnapshot> {
  const temp = Math.max(0.1, Math.min(2.5, temperature));
  const k = Math.max(1, Math.min(scenario.candidates.length, Math.floor(topK)));
  const pCutoff = Math.max(0.05, Math.min(1.0, topP));

  const tokens = scenario.candidates.map((c) => c.token);
  const rawLogits = scenario.candidates.map((c) => c.logit);
  const scaledLogits = rawLogits.map((z) => z / temp);
  const baseProbs = stableSoftmax(scaledLogits);

  const order = tokens.map((_, i) => i).sort((a, b) => scaledLogits[b] - scaledLogits[a]);
  const topKSet = new Set(order.slice(0, k));
  const topKMask = tokens.map((_, i) => topKSet.has(i));
  const topKLogits = scaledLogits.map((z, i) => (topKMask[i] ? z : -Infinity));
  const topKProbs = stableSoftmax(topKLogits);

  const keptMask = tokens.map(() => false);
  let cum = 0;
  for (const idx of order) {
    if (!topKMask[idx]) continue;
    if (cum >= pCutoff && keptMask.some(Boolean)) break;
    keptMask[idx] = true;
    cum += topKProbs[idx];
  }
  const maskedLogits = scaledLogits.map((z, i) => (keptMask[i] ? z : -Infinity));
  const finalProbs = stableSoftmax(maskedLogits);
  const sampledToken = sampleFromProbs(tokens, finalProbs, sampleRoll);
  const keptCount = keptMask.filter(Boolean).length;

  const base = { temperature: temp, topK: k, topP: pCutoff, tokens, rawLogits, scaledLogits, baseProbs, sampleRoll };
  const steps: TraceStep<SoftmaxSnapshot>[] = [
    makeStep(0, `Raw logits from LM head for "${scenario.prompt} ___".`, { ...base, phase: 'logits', keptMask: tokens.map(() => true), finalProbs: stableSoftmax(rawLogits), sampledToken: null }),
    makeStep(1, `Find max logit (${Math.max(...rawLogits).toFixed(1)}) for numerically stable softmax (prevents exp overflow).`, { ...base, phase: 'temp', keptMask: tokens.map(() => true), finalProbs: stableSoftmax(rawLogits), sampledToken: null }),
    makeStep(2, `Scale logits by 1 / T (T = ${temp.toFixed(1)}): lower T sharpens peaks, higher T flattens.`, { ...base, phase: 'temp', keptMask: tokens.map(() => true), finalProbs: baseProbs, sampledToken: null }),
    makeStep(3, `Apply Top-k filter (k = ${k}): keep only the ${k} highest-scoring tokens.`, { ...base, phase: 'topk', keptMask: topKMask, finalProbs: topKProbs, sampledToken: null }),
  ];

  const runningMask = tokens.map(() => false);
  let runningCum = 0;
  for (const idx of order) {
    if (!topKMask[idx]) continue;
    if (runningCum >= pCutoff && runningMask.some(Boolean)) break;
    runningMask[idx] = true;
    runningCum += topKProbs[idx];
    const partialProbs = stableSoftmax(scaledLogits.map((z, i) => (runningMask[i] ? z : -Infinity)));
    steps.push(makeStep(steps.length, `Top-p nucleus: keep "${tokens[idx]}" (cum p = ${(Math.min(1, runningCum) * 100).toFixed(1)}% / target ${(pCutoff * 100).toFixed(0)}%).`, { ...base, phase: 'topp', keptMask: runningMask, finalProbs: partialProbs, sampledToken: null }));
  }

  steps.push(makeStep(steps.length, `Renormalize ${keptCount} kept token(s) via stable softmax: Σp = ${finalProbs.reduce((a, b) => a + b, 0).toFixed(2)}.`, { ...base, phase: 'softmax', keptMask, finalProbs, sampledToken: null }));
  steps.push(makeStep(steps.length, `Sampled next token "${sampledToken}" (p = ${((finalProbs[tokens.indexOf(sampledToken)] ?? 0) * 100).toFixed(1)}%).`, { ...base, phase: 'sample', keptMask, finalProbs, sampledToken }));

  return { algorithm: 'Output Softmax & Sampling', complexity: { time: 'O(V log V)', space: 'O(V)' }, steps };
}
