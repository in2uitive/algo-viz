import type { TraceResult, TraceStep } from './trace';

export const EMBED_DIM = 4;
export const MAX_EMBED_TOKENS = 6;

export type EmbeddingsPhase = 'tokenize' | 'lookup' | 'position' | 'combine';

export interface EmbeddingsScenario {
  readonly id: string;
  readonly label: string;
  readonly summary: string;
  readonly text: string;
}

export interface EmbeddingsSnapshot {
  readonly phase: EmbeddingsPhase;
  readonly dim: number;
  readonly tokens: readonly string[];
  readonly tokenIds: readonly number[];
  readonly emb: readonly (readonly number[])[];
  readonly posEnc: readonly (readonly number[])[];
  readonly combined: readonly (readonly number[])[];
  readonly activeRow: number | null;
}

export const EMBED_SCENARIOS: readonly EmbeddingsScenario[] = [
  { id: 'cat', label: 'The cat sat', summary: 'Short sentence showing token IDs + sinusoidal position wave', text: 'The cat sat down' },
  { id: 'repeat', label: 'Order matters', summary: 'Identical words ("dog" twice) get different final vectors from PE', text: 'dog bites dog' },
];

function stableHash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function tokenizeText(raw: string): { token: string; id: number }[] {
  const parts = raw.trim().split(/\s+/).filter(Boolean).slice(0, MAX_EMBED_TOKENS);
  return parts.map((token) => ({ token, id: stableHash(token.toLowerCase()) % 32000 }));
}

function lookupEmbedding(tokenId: number, dim: number): number[] {
  return Array.from({ length: dim }, (_, d) => {
    const raw = Math.sin((tokenId + 1) * (d + 1.37)) * 0.7;
    return Number(raw.toFixed(4));
  });
}

export function positionalEncoding(pos: number, dim: number): number[] {
  return Array.from({ length: dim }, (_, i) => {
    const pairIdx = Math.floor(i / 2);
    const angle = pos / 10000 ** ((2 * pairIdx) / dim);
    return i % 2 === 0 ? Math.sin(angle) : Math.cos(angle);
  });
}

const cloneMat = (m: readonly (readonly number[])[]): number[][] => m.map((r) => [...r]);

function makeStep(index: number, description: string, state: EmbeddingsSnapshot): TraceStep<EmbeddingsSnapshot> {
  return {
    index,
    description,
    state: {
      phase: state.phase,
      dim: state.dim,
      tokens: [...state.tokens],
      tokenIds: [...state.tokenIds],
      emb: cloneMat(state.emb),
      posEnc: cloneMat(state.posEnc),
      combined: cloneMat(state.combined),
      activeRow: state.activeRow,
    },
  };
}

export function generateEmbeddingsTrace(rawText: string): TraceResult<EmbeddingsSnapshot> {
  const items = tokenizeText(rawText);
  if (items.length === 0) {
    return {
      algorithm: 'Tokenizer & Embeddings',
      complexity: { time: 'O(n · d)', space: 'O(n · d)' },
      steps: [
        makeStep(0, 'Input is empty — enter text to tokenize and embed.', {
          phase: 'tokenize', dim: EMBED_DIM, tokens: [], tokenIds: [], emb: [], posEnc: [], combined: [], activeRow: null,
        }),
      ],
    };
  }

  const tokens = items.map((x) => x.token);
  const tokenIds = items.map((x) => x.id);
  const emb = tokenIds.map((id) => lookupEmbedding(id, EMBED_DIM));
  const posEnc = tokens.map((_, pos) => positionalEncoding(pos, EMBED_DIM));
  const combined = emb.map((row, p) => row.map((v, d) => v + posEnc[p][d]));
  const zeroMat = tokens.map(() => Array.from({ length: EMBED_DIM }, () => 0));

  const base = { dim: EMBED_DIM, tokens, tokenIds };
  const steps: TraceStep<EmbeddingsSnapshot>[] = [
    makeStep(0, `Split prompt into ${tokens.length} token(s) and map each to a vocabulary ID (capped at ${MAX_EMBED_TOKENS}).`, { ...base, phase: 'tokenize', emb: zeroMat, posEnc: zeroMat, combined: zeroMat, activeRow: null }),
  ];

  tokens.forEach((tok, p) => {
    const partial = emb.map((row, i) => (i <= p ? row : zeroMat[i]));
    steps.push(makeStep(steps.length, `Lookup embedding for "${tok}" (#${tokenIds[p]}) → d=${EMBED_DIM} vector.`, { ...base, phase: 'lookup', emb: partial, posEnc: zeroMat, combined: zeroMat, activeRow: p }));
  });
  tokens.forEach((tok, p) => {
    const partial = posEnc.map((row, i) => (i <= p ? row : zeroMat[i]));
    steps.push(makeStep(steps.length, `Compute sinusoidal PE(pos=${p}) for "${tok}" using alternating sin/cos waves in [-1, 1].`, { ...base, phase: 'position', emb, posEnc: partial, combined: zeroMat, activeRow: p }));
  });
  tokens.forEach((tok, p) => {
    const partial = combined.map((row, i) => (i <= p ? row : zeroMat[i]));
    steps.push(makeStep(steps.length, `Combine pos=${p} ("${tok}"): x = emb[${p}] + PE[${p}].`, { ...base, phase: 'combine', emb, posEnc, combined: partial, activeRow: p }));
  });

  return { algorithm: 'Tokenizer & Embeddings', complexity: { time: 'O(n · d)', space: 'O(n · d)' }, steps };
}
