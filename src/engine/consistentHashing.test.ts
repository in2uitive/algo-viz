import { describe, expect, it } from 'vitest';
import {
  CONSISTENT_HASH_SCENARIOS,
  MAX_SERVERS,
  buildRingNodes,
  generateAddServerTrace,
  generateLookupKeyTrace,
  generateRemoveServerTrace,
  generateRingInitTrace,
  hashAngle,
  routeKey,
} from './consistentHashing';

describe('Consistent hashing invariants', () => {
  it('maps 1..3 virtual nodes per server to 0..359 deg and routes clockwise with wrap-around', () => {
    const servers = ['cache-a', 'cache-b', 'cache-c'];
    for (const vnodes of [1, 2, 3]) {
      const nodes = buildRingNodes(servers, vnodes);
      expect(nodes).toHaveLength(servers.length * vnodes);
      for (let i = 0; i < nodes.length; i += 1) {
        expect(nodes[i].angle).toBeGreaterThanOrEqual(0);
        expect(nodes[i].angle).toBeLessThan(360);
        if (i > 0) expect(nodes[i].angle).toBeGreaterThanOrEqual(nodes[i - 1].angle);
      }
    }

    const nodes = buildRingNodes(['node-1', 'node-2'], 1);
    const maxAngle = nodes[nodes.length - 1].angle;
    let wrapKey = 'wrap-0';
    for (let i = 0; i < 500; i += 1) {
      const candidate = `wrap-${i}`;
      if (hashAngle(candidate) > maxAngle) { wrapKey = candidate; break; }
    }
    expect(hashAngle(wrapKey)).toBeGreaterThan(maxAngle);
    const routed = routeKey(wrapKey, nodes);
    expect(routed.wrapped).toBe(true);
    expect(routed.owner).toBe(nodes[0].server);
    expect(routed.vnodeId).toBe(nodes[0].id);
  });

  it('computes exact migrated keys and percentage on add/remove and preserves snapshot immutability', () => {
    const scenario = CONSISTENT_HASH_SCENARIOS[0];
    const before = generateRingInitTrace(scenario.servers, scenario.keys, 2);
    const prevOwners = new Map(before.steps[before.steps.length - 1].state.keys.map((k) => [k.key, k.owner]));

    const addTrace = generateAddServerTrace(scenario.servers, scenario.keys, 2, 'cache-d');
    const finalAdd = addTrace.steps[addTrace.steps.length - 1].state;
    const expectedMigrated = finalAdd.keys.filter((k) => prevOwners.get(k.key) !== k.owner).map((k) => k.key);

    expect(addTrace.steps[0].state.servers).toEqual(scenario.servers);
    expect(addTrace.steps[0].state.servers).not.toBe(finalAdd.servers);
    expect(finalAdd.servers).toContain('cache-d');
    expect(finalAdd.migratedKeys).toEqual(expectedMigrated);
    expect(finalAdd.migratedPercent).toBe(Math.round((expectedMigrated.length / scenario.keys.length) * 100));

    const rmTrace = generateRemoveServerTrace(finalAdd.servers, scenario.keys, 2, 'cache-d');
    const finalRm = rmTrace.steps[rmTrace.steps.length - 1].state;
    expect(finalRm.servers).toEqual(scenario.servers);
    expect(finalRm.keys.every((k) => k.owner === prevOwners.get(k.key))).toBe(true);
  });
});

describe('Consistent hashing edge cases', () => {
  it('rejects blank and duplicate server names and enforces the 6-server cap', () => {
    const blank = generateAddServerTrace(['s1'], ['k1'], 2, '   ');
    expect(blank.steps[0].state.servers).toEqual(['s1']);
    expect(blank.steps[0].state.statusMessage).toMatch(/blank/i);

    const dup = generateAddServerTrace(['s1'], ['k1'], 2, 's1');
    expect(dup.steps[0].state.servers).toEqual(['s1']);
    expect(dup.steps[0].state.statusMessage).toMatch(/already exists/i);

    const fullServers = Array.from({ length: MAX_SERVERS }, (_, i) => `s${i + 1}`);
    const capped = generateAddServerTrace(fullServers, ['k1'], 2, 's7');
    expect(capped.steps[0].state.servers).toHaveLength(MAX_SERVERS);
    expect(capped.steps[0].state.statusMessage).toMatch(/maximum 6/i);
  });

  it('handles an empty 0-server ring safely during lookup without throwing', () => {
    const trace = generateLookupKeyTrace([], ['user:1'], 2, 'user:1');
    const last = trace.steps[trace.steps.length - 1];
    expect(last.description).toMatch(/No servers on ring/i);
    expect(last.state.ringNodes).toHaveLength(0);
    expect(last.state.keys[0].owner).toBeNull();
  });
});
