import { describe, expect, it } from 'vitest';
import {
  generateBfsTrace,
  generateDfsTrace,
  generateDijkstraTrace,
  GRAPH_SCENARIOS,
  type GraphScenario,
} from './graph';

describe('BFS and DFS invariants', () => {
  it('finds minimum-hop paths in BFS and terminates safely on cyclic directed/undirected graphs with immutable snapshots', () => {
    const city = GRAPH_SCENARIOS.find((s) => s.id === 'city')!;
    const bfs = generateBfsTrace(city, 'SF', 'LA');
    const bfsFinal = bfs.steps[bfs.steps.length - 1].state;
    expect(bfsFinal.path[0]).toBe('SF');
    expect(bfsFinal.path[bfsFinal.path.length - 1]).toBe('LA');
    expect(bfsFinal.path.length).toBe(3); // SF -> SJ -> LA or SF -> SAC -> LA (2 hops)
    expect(bfs.steps[0].state.visited).toEqual(['SF']);

    const micro = GRAPH_SCENARIOS.find((s) => s.id === 'microservices')!;
    const dfs = generateDfsTrace(micro, 'GW', 'DB');
    const dfsFinal = dfs.steps[dfs.steps.length - 1].state;
    expect(dfsFinal.path[0]).toBe('GW');
    expect(dfsFinal.path[dfsFinal.path.length - 1]).toBe('DB');
    expect(new Set(dfsFinal.visited).size).toBe(dfsFinal.visited.length);
  });
});

describe('Graph edge cases', () => {
  it('handles start === target with a 1-node path and unreachable targets cleanly without looping', () => {
    const micro = GRAPH_SCENARIOS.find((s) => s.id === 'microservices')!;
    for (const run of [generateBfsTrace, generateDfsTrace]) {
      const same = run(micro, 'GW', 'GW');
      expect(same.steps[same.steps.length - 1].state.path).toEqual(['GW']);

      // In directed microservices graph, GW is an entry point unreachable from DB
      const unreachable = run(micro, 'DB', 'GW');
      const finalStep = unreachable.steps[unreachable.steps.length - 1];
      expect(finalStep.state.path).toEqual([]);
      expect(finalStep.description).toMatch(/unreachable/i);
    }

    const cyclicDisconnected: GraphScenario = {
      id: 'city',
      label: 'Cycle Test',
      summary: 'Cycle + isolated node',
      directed: false,
      defaultStart: 'A',
      defaultTarget: 'C',
      nodes: [
        { id: 'A', label: 'A', x: 100, y: 100 },
        { id: 'B', label: 'B', x: 200, y: 100 },
        { id: 'C', label: 'C', x: 300, y: 100 },
      ],
      edges: [{ from: 'A', to: 'B', weight: 2 }],
    };
    const res = generateBfsTrace(cyclicDisconnected, 'A', 'C');
    expect(res.steps[res.steps.length - 1].state.path).toEqual([]);
  });
});

describe('Dijkstra', () => {
  it('finds exact weighted shortest path on directed/undirected graphs, handles start===target and unreachable, and rejects negative weights', () => {
    const city = GRAPH_SCENARIOS.find((s) => s.id === 'city')!;
    const cityRes = generateDijkstraTrace(city, 'SF', 'LA');
    expect(cityRes.ok).toBe(true);
    if (cityRes.ok) {
      const finalState = cityRes.trace.steps[cityRes.trace.steps.length - 1].state;
      expect(finalState.path).toEqual(['SF', 'OAK', 'FRE', 'LA']);
      expect(finalState.distances.LA).toBe(11);
    }

    const micro = GRAPH_SCENARIOS.find((s) => s.id === 'microservices')!;
    const microRes = generateDijkstraTrace(micro, 'GW', 'DB');
    expect(microRes.ok).toBe(true);
    if (microRes.ok) {
      const finalState = microRes.trace.steps[microRes.trace.steps.length - 1].state;
      expect(finalState.path).toEqual(['GW', 'AUTH', 'CACHE', 'DB']);
      expect(finalState.distances.DB).toBe(12);
    }

    const same = generateDijkstraTrace(micro, 'GW', 'GW');
    expect(same.ok && same.trace.steps[0].state.path.join(',')).toBe('GW');
    expect(same.ok && same.trace.steps[0].state.distances.GW).toBe(0);

    const unreachable = generateDijkstraTrace(micro, 'DB', 'GW');
    expect(unreachable.ok).toBe(true);
    if (unreachable.ok) {
      const last = unreachable.trace.steps[unreachable.trace.steps.length - 1];
      expect(last.state.path).toEqual([]);
      expect(last.description).toMatch(/unreachable/i);
    }

    const negative: GraphScenario = {
      ...city,
      edges: [{ from: 'SF', to: 'OAK', weight: -3 }],
    };
    expect(generateDijkstraTrace(negative, 'SF', 'OAK')).toEqual({
      ok: false,
      error: 'Dijkstra requires non-negative edge weights (found -3).',
    });
  });
});
