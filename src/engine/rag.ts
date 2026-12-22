import type { TraceResult, TraceStep } from './trace';

export type RagPhase = 'embed' | 'score' | 'retrieve' | 'rerank' | 'pack' | 'answer';
export type RagStatus = 'waiting' | 'scored' | 'retrieved' | 'skipped' | 'packed' | 'dropped';

export interface RagChunk { readonly id: string; readonly text: string; readonly tokens: number; readonly vec: readonly number[] }
export interface RagOptions { readonly topK: number; readonly budget: number; readonly rerank: boolean }
export interface RagRow { readonly id: string; readonly text: string; readonly tokens: number; readonly similarity: number; readonly relevance: number | null; readonly status: RagStatus }

export interface RagScenario {
  readonly id: string;
  readonly label: string;
  readonly summary: string;
  readonly question: string;
  readonly vec: readonly number[];
  readonly relevance: Readonly<Record<string, number>>; // scripted cross-encoder scores by chunk id
  readonly answerId: string | null; // the chunk that holds the answer, if any does
  readonly answer: string;
}

export interface RagSnapshot {
  readonly phase: RagPhase;
  readonly rows: readonly RagRow[];
  readonly activeId: string | null;
  readonly usedTokens: number;
  readonly outcome: 'grounded' | 'not-found' | null;
}

// Toy 3-d vectors. Real embedding models output hundreds or thousands of dimensions.
export const RAG_CHUNKS: readonly RagChunk[] = [
  { id: 'returns-policy', text: 'Returns close after 30 days. Later requests get store credit.', tokens: 400, vec: [0.6, 0.6, 0.4] },
  { id: 'refund-timing', text: 'Approved refunds reach your card in 5 to 7 business days.', tokens: 350, vec: [0.8, 0.5, 0.1] },
  { id: 'refund-steps', text: 'To start a refund, open Orders and choose Request refund.', tokens: 300, vec: [0.9, 0.1, 0.2] },
  { id: 'size-exchange', text: 'Swap for another size free of charge, once per order.', tokens: 250, vec: [0.5, 0, 0.7] },
  { id: 'shipping-times', text: 'Standard shipping takes 3 to 5 business days.', tokens: 250, vec: [0, 0.9, 0.5] },
  { id: 'gift-cards', text: 'Gift cards never expire and work on any item.', tokens: 200, vec: [0.1, 0.1, 0.9] },
];

export const RAG_SCENARIOS: readonly RagScenario[] = [
  {
    id: 'near-miss',
    label: 'Near-Miss Question',
    summary: 'Two chunks sound closer to the question than the one that answers it',
    question: 'Can I still get a refund after 45 days?',
    vec: [0.9, 0.4, -0.1],
    relevance: { 'returns-policy': 0.95, 'refund-timing': 0.48, 'refund-steps': 0.31, 'size-exchange': 0.12, 'shipping-times': 0.05, 'gift-cards': 0.04 },
    answerId: 'returns-policy',
    answer: 'Not as a refund. Returns close after 30 days, but you can still get store credit.',
  },
  {
    id: 'easy',
    label: 'Easy Question',
    summary: 'The right chunk already ranks first, so k=1 without reranking is enough',
    question: 'How long does standard delivery take?',
    vec: [0, 0.8, 0.3],
    relevance: { 'returns-policy': 0.08, 'refund-timing': 0.21, 'refund-steps': 0.03, 'size-exchange': 0.02, 'shipping-times': 0.97, 'gift-cards': 0.01 },
    answerId: 'shipping-times',
    answer: 'Standard shipping takes 3 to 5 business days.',
  },
  {
    id: 'unanswerable',
    label: 'Unanswerable Question',
    summary: 'No chunk covers this, but top-k still returns the nearest ones',
    question: 'Do you match competitor prices?',
    vec: [0.4, -0.7, 0.5],
    relevance: { 'returns-policy': 0.04, 'refund-timing': 0.02, 'refund-steps': 0.03, 'size-exchange': 0.07, 'shipping-times': 0.01, 'gift-cards': 0.06 },
    answerId: null,
    answer: '',
  },
];

const dot = (a: readonly number[], b: readonly number[]) => a.reduce((sum, v, i) => sum + v * b[i], 0);

export const cosine = (a: readonly number[], b: readonly number[]): number => dot(a, b) / Math.sqrt(dot(a, a) * dot(b, b));

function missingReason(source: RagRow | undefined, topK: number): string {
  if (!source) return 'no chunk covers this question. Top-k returns the nearest chunks even when none are relevant.';
  if (source.status === 'dropped') return `${source.id} was retrieved but did not fit the token budget.`;
  return `${source.id} holds the answer but ranked outside the top ${topK}. A reranker cannot fix what retrieval missed.`;
}

export function generateRagTrace(scenario: RagScenario, { topK, budget, rerank }: RagOptions): TraceResult<RagSnapshot> {
  const steps: TraceStep<RagSnapshot>[] = [];
  let usedTokens = 0;
  let rows: readonly RagRow[] = RAG_CHUNKS.map(({ id, text, tokens, vec }) => ({ id, text, tokens, similarity: cosine(scenario.vec, vec), relevance: null, status: 'waiting' }));

  const push = (phase: RagPhase, description: string, activeId: string | null = null, outcome: RagSnapshot['outcome'] = null) =>
    steps.push({ index: steps.length, description, state: { phase, rows, activeId, usedTokens, outcome } });
  const setStatus = (id: string, status: RagStatus) => { rows = rows.map((r) => (r.id === id ? { ...r, status } : r)); };

  push('embed', `Embed the question into the same vector space as the ${rows.length} stored chunks.`);
  for (const { id, similarity } of rows) {
    setStatus(id, 'scored');
    push('score', `Similarity to ${id}: ${similarity.toFixed(2)}.`, id);
  }

  rows = [...rows].sort((a, b) => b.similarity - a.similarity).map((r, i) => ({ ...r, status: i < topK ? 'retrieved' : 'skipped' }));
  push('retrieve', `Keep the top ${topK}: ${rows.slice(0, topK).map((r) => r.id).join(', ')}.`);

  if (rerank) {
    const reranked = rows.slice(0, topK).map((r) => ({ ...r, relevance: scenario.relevance[r.id] })).sort((a, b) => b.relevance - a.relevance);
    rows = [...reranked, ...rows.slice(topK)];
    push('rerank', `The reranker reads the question with each kept chunk and puts ${rows[0].id} first.`);
  }

  for (const { id, tokens } of rows.slice(0, topK)) {
    const left = budget - usedTokens;
    const fits = tokens <= left;
    if (fits) usedTokens += tokens;
    setStatus(id, fits ? 'packed' : 'dropped');
    push('pack', fits ? `${id} fits: ${usedTokens}/${budget} tokens used.` : `${id} needs ${tokens} tokens but only ${left} are left, so it is dropped.`, id);
  }

  const source = rows.find((r) => r.id === scenario.answerId);
  if (source?.status === 'packed') push('answer', `Grounded: ${source.id} is in the prompt, so the model can answer and cite it.`, source.id, 'grounded');
  else push('answer', `Not found: ${missingReason(source, topK)}`, null, 'not-found');

  return { algorithm: 'RAG Retrieval', complexity: { time: 'O(n · d) scan', space: 'O(n · d)' }, steps };
}
