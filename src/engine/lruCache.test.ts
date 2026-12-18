import { describe, expect, it } from 'vitest';
import {
  LRU_SCENARIOS,
  createEmptyLruState,
  generateLruGetTrace,
  generateLruPutTrace,
  generateLruScenarioTrace,
  type LruSnapshot,
} from './lruCache';

function assertMapDllSync(snap: LruSnapshot) {
  expect(snap.mapEntries).toHaveLength(snap.order.length);
  const mapByKey = new Map(snap.mapEntries.map((e) => [e.key, e]));
  for (const node of snap.order) {
    const entry = mapByKey.get(node.key);
    expect(entry).toBeDefined();
    expect(entry?.nodeId).toBe(node.nodeId);
    expect(entry?.value).toBe(node.value);
  }
}

describe('LRU Cache invariants', () => {
  it('keeps Hash Map and DLL in 1-to-1 sync across get/put, promotes hits to MRU, and evicts LRU tail at capacity', () => {
    const scenarioTrace = generateLruScenarioTrace(LRU_SCENARIOS[0]);
    for (const step of scenarioTrace.steps) {
      expect(step.state.order.length).toBeLessThanOrEqual(step.state.capacity);
      assertMapDllSync(step.state);
    }

    const s0 = createEmptyLruState(2);
    const p1 = generateLruPutTrace(s0, 'a', '1').steps.at(-1)!.state;
    const p2 = generateLruPutTrace(p1, 'b', '2').steps.at(-1)!.state;
    expect(p2.order.map((n) => n.key)).toEqual(['b', 'a']);

    const hitTrace = generateLruGetTrace(p2, 'a');
    const afterHit = hitTrace.steps.at(-1)!.state;
    expect(afterHit.order.map((n) => n.key)).toEqual(['a', 'b']);
    expect(afterHit.hits).toBe(1);
    expect(p2.order.map((n) => n.key)).toEqual(['b', 'a']);
    expect(hitTrace.steps[0].state.order).not.toBe(afterHit.order);

    const evictTrace = generateLruPutTrace(afterHit, 'c', '3');
    const afterEvict = evictTrace.steps.at(-1)!.state;
    expect(afterEvict.order.map((n) => n.key)).toEqual(['c', 'a']);
    expect(afterEvict.evictedKey).toBe('b');
    expect(afterEvict.evictions).toBe(1);
    assertMapDllSync(afterEvict);
  });
});

describe('LRU Cache edge cases', () => {
  it('rejects blank keys, updates existing key in place without eviction when full, and keeps order intact on get miss', () => {
    const s0 = createEmptyLruState(2);
    const blankPut = generateLruPutTrace(s0, '   ', 'v').steps.at(-1)!.state;
    expect(blankPut.statusMessage).toMatch(/blank/i);
    expect(blankPut.order).toHaveLength(0);

    const p1 = generateLruPutTrace(s0, 'k1', 'v1').steps.at(-1)!.state;
    const full = generateLruPutTrace(p1, 'k2', 'v2').steps.at(-1)!.state;

    const updated = generateLruPutTrace(full, 'k1', 'v1-new').steps.at(-1)!.state;
    expect(updated.order.map((n) => `${n.key}:${n.value}`)).toEqual(['k1:v1-new', 'k2:v2']);
    expect(updated.evictions).toBe(0);
    expect(updated.evictedKey).toBeNull();
    assertMapDllSync(updated);

    const missed = generateLruGetTrace(updated, 'missing').steps.at(-1)!.state;
    expect(missed.misses).toBe(1);
    expect(missed.hits).toBe(0);
    expect(missed.order.map((n) => n.key)).toEqual(['k1', 'k2']);
    assertMapDllSync(missed);
  });
});
