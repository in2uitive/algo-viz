import { describe, expect, it } from 'vitest';
import {
  MAX_EMBED_TOKENS,
  generateEmbeddingsTrace,
  positionalEncoding,
  tokenizeText,
} from './embeddings';

describe('Embeddings invariants', () => {
  it('tokenizes text deterministically, computes sin/cos PE in [-1,1], sums emb+pe accurately, and clones snapshots', () => {
    const trace = generateEmbeddingsTrace('The cat sat down');
    const last = trace.steps[trace.steps.length - 1].state;

    expect(last.tokens).toEqual(['The', 'cat', 'sat', 'down']);
    expect(last.tokenIds).toHaveLength(4);
    expect(last.tokenIds).toEqual(tokenizeText('The cat sat down').map((t) => t.id));

    for (let pos = 0; pos < last.tokens.length; pos += 1) {
      const pe = positionalEncoding(pos, last.dim);
      for (let d = 0; d < last.dim; d += 1) {
        expect(last.posEnc[pos][d]).toBeCloseTo(pe[d], 6);
        expect(pe[d]).toBeGreaterThanOrEqual(-1);
        expect(pe[d]).toBeLessThanOrEqual(1);
        expect(last.combined[pos][d]).toBeCloseTo(last.emb[pos][d] + last.posEnc[pos][d], 6);
      }
    }
    expect(trace.steps[0].state.combined).not.toBe(last.combined);
  });
});

describe('Embeddings edge cases', () => {
  it('handles blank input safely and caps token count at MAX_EMBED_TOKENS', () => {
    const blank = generateEmbeddingsTrace('   ');
    expect(blank.steps[blank.steps.length - 1].state.tokens).toEqual([]);
    expect(blank.steps[blank.steps.length - 1].description).toMatch(/empty|enter/i);

    const longText = Array.from({ length: 12 }, (_, i) => `tok${i}`).join(' ');
    const capped = generateEmbeddingsTrace(longText).steps.at(-1)!.state;
    expect(capped.tokens).toHaveLength(MAX_EMBED_TOKENS);
  });
});
