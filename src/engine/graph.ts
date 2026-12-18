import type { TraceResult, TraceStep } from './trace';

export type GraphAlgorithm = 'bfs' | 'dfs' | 'dijkstra';
export type GraphScenarioId = 'city' | 'microservices' | 'social';

export interface GraphNode { readonly id: string; readonly label: string; readonly x: number; readonly y: number }
export interface GraphEdge { readonly from: string; readonly to: string; readonly weight: number }
export interface GraphScenario {
  readonly id: GraphScenarioId;
  readonly label: string;
  readonly summary: string;
  readonly directed: boolean;
  readonly defaultStart: string;
  readonly defaultTarget: string;
  readonly nodes: readonly GraphNode[];
  readonly edges: readonly GraphEdge[];
}
export interface GraphSnapshot {
  readonly currentNode: string | null;
  readonly activeEdge: readonly [string, string] | null;
  readonly visited: readonly string[];
  readonly frontier: readonly string[];
  readonly path: readonly string[];
  readonly distances: Readonly<Record<string, number>>;
}

const n = (id: string, label: string, x: number, y: number): GraphNode => ({ id, label, x, y });
const e = (from: string, to: string, weight: number): GraphEdge => ({ from, to, weight });

export const GRAPH_SCENARIOS: readonly GraphScenario[] = [
  {
    id: 'city',
    label: 'City Road Network',
    summary: 'Compare fewest hops (BFS: SF→SJ→LA = 22h) vs. fastest weighted route (Dijkstra: SF→OAK→FRE→LA = 11h).',
    directed: false,
    defaultStart: 'SF',
    defaultTarget: 'LA',
    nodes: [n('SF', 'SF', 90, 120), n('OAK', 'OAK', 230, 55), n('SJ', 'SJ', 250, 195), n('FRE', 'FRE', 400, 75), n('MON', 'MON', 400, 195), n('LA', 'LA', 550, 125)],
    edges: [e('SF', 'OAK', 2), e('SF', 'SJ', 12), e('OAK', 'FRE', 4), e('OAK', 'SJ', 5), e('SJ', 'MON', 4), e('SJ', 'LA', 10), e('FRE', 'LA', 5), e('MON', 'LA', 6)],
  },
  {
    id: 'microservices',
    label: 'Microservice Call Graph',
    summary: 'Directed RPC latencies (ms) from API Gateway through Auth, Orders, Cache, Billing, and DB.',
    directed: true,
    defaultStart: 'GW',
    defaultTarget: 'DB',
    nodes: [n('GW', 'GW', 85, 120), n('AUTH', 'AUTH', 230, 55), n('ORD', 'ORD', 230, 190), n('CACHE', 'CACHE', 395, 55), n('PAY', 'PAY', 395, 190), n('DB', 'DB', 555, 120)],
    edges: [e('GW', 'AUTH', 3), e('GW', 'ORD', 8), e('AUTH', 'CACHE', 2), e('AUTH', 'ORD', 4), e('ORD', 'PAY', 3), e('ORD', 'DB', 9), e('CACHE', 'DB', 7), e('PAY', 'DB', 2)],
  },
  {
    id: 'social',
    label: 'Social Friend Graph',
    summary: 'Find shortest degrees of separation between people in an undirected friend network.',
    directed: false,
    defaultStart: 'ALICE',
    defaultTarget: 'FRANK',
    nodes: [n('ALICE', 'Alice', 85, 120), n('BOB', 'Bob', 225, 55), n('CARA', 'Cara', 225, 190), n('DAN', 'Dan', 395, 55), n('EVA', 'Eva', 395, 190), n('FRANK', 'Frank', 555, 120)],
    edges: [e('ALICE', 'BOB', 1), e('ALICE', 'CARA', 1), e('BOB', 'DAN', 1), e('BOB', 'CARA', 1), e('CARA', 'EVA', 1), e('DAN', 'FRANK', 1), e('EVA', 'FRANK', 1)],
  },
];

export function buildAdjacency(scenario: GraphScenario): Map<string, { to: string; weight: number }[]> {
  const adj = new Map<string, { to: string; weight: number }[]>();
  for (const node of scenario.nodes) adj.set(node.id, []);
  for (const edge of scenario.edges) {
    adj.get(edge.from)?.push({ to: edge.to, weight: edge.weight });
    if (!scenario.directed) adj.get(edge.to)?.push({ to: edge.from, weight: edge.weight });
  }
  return adj;
}

export function reconstructPath(parent: Map<string, string | null>, target: string): string[] {
  const path: string[] = [];
  let cur: string | null | undefined = target;
  while (cur) { path.push(cur); cur = parent.get(cur); }
  return path.reverse();
}

export function makeGraphStep(index: number, description: string, snap: GraphSnapshot): TraceStep<GraphSnapshot> {
  return {
    index,
    description,
    state: { currentNode: snap.currentNode, activeEdge: snap.activeEdge, visited: [...snap.visited], frontier: [...snap.frontier], path: [...snap.path], distances: { ...snap.distances } },
  };
}

export function generateBfsTrace(scenario: GraphScenario, start: string, target: string): TraceResult<GraphSnapshot> {
  const adj = buildAdjacency(scenario);
  const visited = new Set<string>([start]);
  const parent = new Map<string, string | null>([[start, null]]);
  const queue: string[] = [start];
  const steps: TraceStep<GraphSnapshot>[] = [];
  const push = (desc: string, cur: string | null, edge: readonly [string, string] | null, path: string[] = []) =>
    steps.push(makeGraphStep(steps.length, desc, { currentNode: cur, activeEdge: edge, visited: [...visited], frontier: queue, path, distances: {} }));
  const finish = () => ({ algorithm: 'Breadth-First Search (BFS)', complexity: { time: 'O(V + E)', space: 'O(V)' }, steps });

  push(`Enqueue start node ${start} into FIFO Queue`, start, null, start === target ? [start] : []);
  if (start === target) return finish();

  while (queue.length > 0) {
    const u = queue.shift()!;
    push(`Dequeue ${u} from front of Queue`, u, null);
    for (const { to: v } of adj.get(u) ?? []) {
      if (visited.has(v)) continue;
      visited.add(v);
      parent.set(v, u);
      queue.push(v);
      push(`Visit neighbor ${v} via ${u} → ${v} and enqueue`, u, [u, v]);
      if (v !== target) continue;
      const path = reconstructPath(parent, target);
      push(`Reached ${target} in ${path.length - 1} hop(s): ${path.join(' → ')}`, target, [u, v], path);
      return finish();
    }
  }
  push(`Target ${target} is unreachable from ${start}.`, null, null, []);
  return finish();
}

export function generateDfsTrace(scenario: GraphScenario, start: string, target: string): TraceResult<GraphSnapshot> {
  const adj = buildAdjacency(scenario);
  const visited = new Set<string>();
  const parent = new Map<string, string | null>([[start, null]]);
  const stack: string[] = [start];
  const steps: TraceStep<GraphSnapshot>[] = [];
  const push = (desc: string, cur: string | null, edge: readonly [string, string] | null, path: string[] = []) =>
    steps.push(makeGraphStep(steps.length, desc, { currentNode: cur, activeEdge: edge, visited: [...visited], frontier: stack, path, distances: {} }));
  const finish = () => ({ algorithm: 'Depth-First Search (DFS)', complexity: { time: 'O(V + E)', space: 'O(V)' }, steps });

  if (start === target) {
    visited.add(start);
    push(`Start node ${start} is already the target.`, start, null, [start]);
    return finish();
  }
  push(`Push start node ${start} onto LIFO Stack`, start, null);

  while (stack.length > 0) {
    const u = stack.pop()!;
    if (visited.has(u)) continue;
    visited.add(u);
    const via = parent.get(u);
    push(`Pop ${u} from Stack and mark visited`, u, via ? [via, u] : null);
    if (u === target) {
      const path = reconstructPath(parent, target);
      push(`Found ${target} via DFS path: ${path.join(' → ')}`, target, via ? [via, u] : null, path);
      return finish();
    }
    for (const { to: v } of [...(adj.get(u) ?? [])].reverse()) {
      if (visited.has(v)) continue;
      parent.set(v, u);
      stack.push(v);
      push(`Push unvisited neighbor ${v} onto Stack from ${u}`, u, [u, v]);
    }
  }
  push(`Target ${target} is unreachable from ${start}.`, null, null, []);
  return finish();
}

export type DijkstraResult =
  | { readonly ok: true; readonly trace: TraceResult<GraphSnapshot> }
  | { readonly ok: false; readonly error: string };

const formatPq = (pq: readonly { node: string; dist: number }[]): string[] =>
  [...pq].sort((a, b) => a.dist - b.dist).map((item) => `(${item.dist}, ${item.node})`);

export function generateDijkstraTrace(scenario: GraphScenario, start: string, target: string): DijkstraResult {
  const neg = scenario.edges.find((edge) => edge.weight < 0);
  if (neg) return { ok: false, error: `Dijkstra requires non-negative edge weights (found ${neg.weight}).` };

  const adj = buildAdjacency(scenario);
  const dist: Record<string, number> = { [start]: 0 };
  const parent = new Map<string, string | null>([[start, null]]);
  const settled = new Set<string>();
  const pq: { node: string; dist: number }[] = [{ node: start, dist: 0 }];
  const steps: TraceStep<GraphSnapshot>[] = [];
  const push = (desc: string, cur: string | null, edge: readonly [string, string] | null, path: string[] = []) =>
    steps.push(makeGraphStep(steps.length, desc, { currentNode: cur, activeEdge: edge, visited: [...settled], frontier: formatPq(pq), path, distances: dist }));
  const done = (): DijkstraResult => ({ ok: true, trace: { algorithm: "Dijkstra's Shortest Path", complexity: { time: 'O((V + E) log V)', space: 'O(V)' }, steps } });

  if (start === target) {
    settled.add(start);
    push(`Start node ${start} is already the target (cost 0).`, start, null, [start]);
    return done();
  }
  push(`Initialize dist[${start}] = 0 and push (0, ${start}) into Min-Heap`, start, null);

  while (pq.length > 0) {
    pq.sort((a, b) => a.dist - b.dist);
    const { node: u, dist: d } = pq.shift()!;
    if (d > (dist[u] ?? Infinity) || settled.has(u)) {
      push(`Skip stale heap entry (${d}, ${u}) — better distance ${dist[u]} already settled`, u, null);
      continue;
    }
    settled.add(u);
    const via = parent.get(u);
    push(`Pop min (${d}, ${u}) from Min-Heap and settle dist[${u}] = ${d}`, u, via ? [via, u] : null);
    if (u === target) {
      const path = reconstructPath(parent, target);
      push(`Shortest path to ${target} (cost ${d}): ${path.join(' → ')}`, target, via ? [via, u] : null, path);
      return done();
    }
    for (const { to: v, weight } of adj.get(u) ?? []) {
      if (settled.has(v)) continue;
      const cand = d + weight;
      const prev = dist[v];
      if (prev !== undefined && cand >= prev) continue;
      dist[v] = cand;
      parent.set(v, u);
      pq.push({ node: v, dist: cand });
      push(`Relax ${u} → ${v}: ${d} + ${weight} = ${cand} < ${prev ?? '∞'} → update dist[${v}]`, u, [u, v]);
    }
  }
  push(`Target ${target} is unreachable from ${start}.`, null, null, []);
  return done();
}
