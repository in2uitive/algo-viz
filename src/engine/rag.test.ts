import { describe, expect, it } from 'vitest';
import { RAG_CODE } from './pseudocode';
import { RAG_CHUNKS, RAG_SCENARIOS, cosine, generateRagTrace } from './rag';

const [refund] = RAG_SCENARIOS;
const everyRun = () => RAG_SCENARIOS.flatMap((scenario) => [1, 3, 5].flatMap((topK) => [400, 800, 1200].flatMap((budget) => [true, false].map((rerank) => (
  { scenario, topK, budget, steps: generateRagTrace(scenario, { topK, budget, rerank }).steps }
)))));

describe('RAG invariants', () => {
  it('ranks every chunk by cosine similarity and keeps exactly the top k', () => {
    expect(cosine([3, 4], [4, 3])).toBeCloseTo(0.96);

    const { steps } = generateRagTrace(refund, { topK: 3, budget: 800, rerank: false });
    expect(steps.filter((s) => s.state.phase === 'score')).toHaveLength(RAG_CHUNKS.length);

    const { rows } = steps.find((s) => s.state.phase === 'retrieve')!.state;
    const sims = rows.map((r) => r.similarity);
    expect(sims).toEqual([...sims].sort((a, b) => b - a));
    expect(rows.map((r) => r.status)).toEqual(['retrieved', 'retrieved', 'retrieved', 'skipped', 'skipped', 'skipped']);
  });

  it('reranks only the retrieved chunks and can move the best one up', () => {
    const { steps } = generateRagTrace(refund, { topK: 3, budget: 800, rerank: true });
    const before = steps.find((s) => s.state.phase === 'retrieve')!.state.rows.map((r) => r.id);
    const { rows } = steps.find((s) => s.state.phase === 'rerank')!.state;

    expect(before.indexOf('returns-policy')).toBe(2);
    expect(rows[0].id).toBe('returns-policy');
    expect(rows.slice(0, 3).map((r) => r.id).sort()).toEqual(before.slice(0, 3).sort());
    expect(rows.map((r) => r.relevance !== null)).toEqual([true, true, true, false, false, false]);

    const off = generateRagTrace(refund, { topK: 3, budget: 800, rerank: false });
    expect(off.steps.some((s) => s.state.phase === 'rerank')).toBe(false);
  });

  it('packs chunks in order without ever exceeding the token budget', () => {
    for (const { topK, budget, steps } of everyRun()) {
      for (const { state } of steps) {
        const packed = state.rows.filter((r) => r.status === 'packed').reduce((sum, r) => sum + r.tokens, 0);
        expect(state.usedTokens).toBe(packed);
        expect(packed).toBeLessThanOrEqual(budget);
      }
      const order = steps.filter((s) => s.state.phase === 'pack').map((s) => s.state.activeId);
      expect(order).toEqual(steps.at(-1)!.state.rows.slice(0, topK).map((r) => r.id));
    }
    // A chunk that does not fit is skipped, and a smaller one after it can still go in.
    const unanswerable = RAG_SCENARIOS.find((s) => s.id === 'unanswerable')!;
    const { rows } = generateRagTrace(unanswerable, { topK: 5, budget: 800, rerank: true }).steps.at(-1)!.state;
    expect(rows.map((r) => r.status)).toEqual(['packed', 'packed', 'dropped', 'packed', 'dropped', 'skipped']);
  });

  it('never mutates earlier snapshots and maps every phase to a code line', () => {
    const { steps } = generateRagTrace(refund, { topK: 3, budget: 800, rerank: true });
    expect(steps[0].state.rows.every((r) => r.status === 'waiting' && r.relevance === null)).toBe(true);
    expect(steps[0].state.usedTokens).toBe(0);
    expect([...new Set(steps.map((s) => s.state.phase))]).toEqual(RAG_CODE.lines.map((l) => l.id));
  });
});

describe('RAG edge cases', () => {
  const last = (scenario = refund, options = {}) => generateRagTrace(scenario, { topK: 3, budget: 800, rerank: true, ...options }).steps.at(-1)!;

  it('grounds the answer only when the chunk holding it reaches the prompt', () => {
    expect(last().state.outcome).toBe('grounded');

    const notRetrieved = last(refund, { topK: 1 });
    expect(notRetrieved.state.outcome).toBe('not-found');
    expect(notRetrieved.description).toMatch(/returns-policy.*top 1/);

    const notPacked = last(refund, { rerank: false });
    expect(notPacked.state.outcome).toBe('not-found');
    expect(notPacked.description).toMatch(/returns-policy.*budget/);
    expect(last(refund, { rerank: false, budget: 1200 }).state.outcome).toBe('grounded');
    expect(last(refund, { budget: 400 }).state.outcome).toBe('grounded'); // returns-policy fills the budget exactly
  });

  it('never answers a question the chunks do not cover, whatever the settings', () => {
    const unanswerable = everyRun().filter((run) => run.scenario.answerId === null);
    expect(unanswerable.length).toBeGreaterThan(0);
    for (const { steps } of unanswerable) expect(steps.at(-1)!.state.outcome).toBe('not-found');

    const widest = last(unanswerable[0].scenario, { topK: RAG_CHUNKS.length, budget: 9999 });
    expect(widest.state.rows.every((r) => r.status === 'packed')).toBe(true);
    expect(widest.state.outcome).toBe('not-found');
    expect(widest.description).toMatch(/no chunk covers/);
  });

  it('needs neither reranking nor a larger k when the right chunk already ranks first', () => {
    const easy = RAG_SCENARIOS.find((s) => s.id === 'easy')!;
    expect(last(easy, { topK: 1, rerank: false }).state.outcome).toBe('grounded');
  });
});
