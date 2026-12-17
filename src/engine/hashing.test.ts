import { describe, expect, it } from 'vitest';
import { computeHash, createHashTableState, MAX_HASH_CAPACITY, runHashOperationTrace, type HashMode } from './hashing';

describe('Hashing invariants', () => {
  it('supports insert, duplicate update, search, delete, and auto-rehash (>0.75) preserving all live keys in both modes', () => {
    for (const mode of ['chaining', 'probing'] as HashMode[]) {
      let state = createHashTableState(mode, 4);
      let sawRehash = false;
      for (const [k, v] of [['apple', '1'], ['banana', '2'], ['cherry', '3'], ['date', '4']]) {
        const res = runHashOperationTrace(state, { type: 'insert', key: k, value: v });
        expect(res.ok).toBe(true);
        if (!res.ok) continue;
        expect(res.trace.steps[0].state.hashCalc).toContain(`% ${state.capacity}`);
        if (res.finalState.capacity > state.capacity) sawRehash = true;
        state = res.finalState;
      }
      expect(sawRehash).toBe(true);
      expect(state.capacity).toBe(8);
      expect(state.size).toBe(4);

      const dup = runHashOperationTrace(state, { type: 'insert', key: 'apple', value: '99' });
      expect(dup.ok).toBe(true);
      if (dup.ok) { expect(dup.finalState.size).toBe(4); state = dup.finalState; }

      for (const [k, expectedVal] of [['apple', '99'], ['banana', '2'], ['cherry', '3'], ['date', '4']]) {
        const found = runHashOperationTrace(state, { type: 'search', key: k });
        expect(found.ok && found.foundValue === expectedVal).toBe(true);
      }

      const del = runHashOperationTrace(state, { type: 'delete', key: 'banana' });
      expect(del.ok).toBe(true);
      if (del.ok) {
        expect(del.finalState.size).toBe(3);
        const afterDel = runHashOperationTrace(del.finalState, { type: 'search', key: 'banana' });
        expect(afterDel.ok && afterDel.foundValue === null).toBe(true);
      }
    }
  });
});

describe('Hashing edge cases', () => {
  it('rejects blank keys, preserves linear-probing chains via tombstones, and caps capacity at 32', () => {
    expect(runHashOperationTrace(createHashTableState('probing', 4), { type: 'insert', key: '   ', value: 'x' })).toEqual({ ok: false, error: 'Key cannot be empty.' });
    const k1 = 'a';
    const targetBucket = computeHash(k1) % 4;
    let k2 = 'b';
    for (let i = 0; i < 200; i += 1) {
      const candidate = `k${i}`;
      if (candidate !== k1 && computeHash(candidate) % 4 === targetBucket) { k2 = candidate; break; }
    }
    let s = createHashTableState('probing', 4);
    for (const [k, v] of [[k1, 'first'], [k2, 'second']]) {
      const r = runHashOperationTrace(s, { type: 'insert', key: k, value: v });
      if (r.ok) s = r.finalState;
    }
    const delFirst = runHashOperationTrace(s, { type: 'delete', key: k1 });
    expect(delFirst.ok).toBe(true);
    if (delFirst.ok) {
      expect(delFirst.finalState.slots[targetBucket].tombstone).toBe(true);
      const lookupSecond = runHashOperationTrace(delFirst.finalState, { type: 'search', key: k2 });
      expect(lookupSecond.ok && lookupSecond.foundValue === 'second').toBe(true);
    }
    let big = createHashTableState('chaining', MAX_HASH_CAPACITY);
    for (let i = 0; i < 28; i += 1) {
      const r = runHashOperationTrace(big, { type: 'insert', key: `item-${i}`, value: String(i) });
      if (r.ok) big = r.finalState;
    }
    expect(big.capacity).toBe(MAX_HASH_CAPACITY);
    expect(big.size).toBe(28);
  });
});
