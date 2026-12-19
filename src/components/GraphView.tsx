import { useMemo, useState } from 'react';
import { generateBfsTrace, generateDfsTrace, generateDijkstraTrace, GRAPH_SCENARIOS, type GraphAlgorithm, type GraphEdge, type GraphNode, type GraphScenario, type GraphScenarioId, type GraphSnapshot } from '../engine/graph';
import { activeGraphLine, GRAPH_CODE } from '../engine/pseudocode';
import { DEFAULT_SPEED_MS } from '../engine/trace';
import { CodePanel } from './CodePanel';
import { PlaybackControls } from './PlaybackControls';
import { ProblemBanner } from './ProblemBanner';

const BANNER_COPY: Readonly<Record<GraphAlgorithm, { title: string; realWorld: string; goal: string; whenToUse: string; howToRead: string }>> = {
  bfs: {
    title: 'Breadth-First Search (BFS)',
    realWorld: 'Shortest-hop routing, social degrees of separation, web crawlers',
    goal: 'Explore nodes level-by-level using a FIFO Queue so the first time Target is reached is guaranteed to use the fewest hops.',
    whenToUse: 'Use for unweighted shortest-hop paths or level-order traversal. Avoid when edge weights differ (use Dijkstra instead) or graphs are extremely wide (Queue memory).',
    howToRead: 'Amber = current node, sky = active edge / frontier Queue, indigo = visited, emerald = final shortest-hop path.',
  },
  dfs: {
    title: 'Depth-First Search (DFS)',
    realWorld: 'Cycle detection, topological sort, maze/dependency pathfinding',
    goal: 'Explore as deep as possible along each branch using a LIFO Stack before backtracking to unvisited neighbors.',
    whenToUse: 'Use for reachability, cycle detection, topological ordering, and connected components with O(depth) memory. Avoid when you need guaranteed shortest paths.',
    howToRead: 'Amber = popped node, sky = active edge / Stack frontier, indigo = visited, emerald = discovered path.',
  },
  dijkstra: {
    title: "Dijkstra's Shortest Path",
    realWorld: 'GPS navigation (Google Maps), network packet routing (OSPF), lowest-latency RPCs',
    goal: 'Find the minimum total-weight path from Start to Target by greedily settling the closest unsettled node via a Min-Heap.',
    whenToUse: 'Use for weighted shortest paths when all edge weights are non-negative (w ≥ 0). Avoid with negative edges (use Bellman-Ford) or unweighted graphs (BFS is simpler).',
    howToRead: 'Amber = settled min node, sky = relaxing edge, indigo = settled set, emerald = lowest-cost weighted path.',
  },
};

function edgeOnPath(edge: GraphEdge, path: readonly string[], directed: boolean): boolean {
  for (let i = 0; i < path.length - 1; i += 1) {
    if (path[i] === edge.from && path[i + 1] === edge.to) return true;
    if (!directed && path[i] === edge.to && path[i + 1] === edge.from) return true;
  }
  return false;
}

function isEdgeActive(edge: GraphEdge, active: readonly [string, string] | null, directed: boolean): boolean {
  if (!active) return false;
  if (active[0] === edge.from && active[1] === edge.to) return true;
  return !directed && active[0] === edge.to && active[1] === edge.from;
}

function nodeColors(id: string, state: GraphSnapshot, target: string): { fill: string; stroke: string } {
  if (state.path.includes(id)) return { fill: '#065f46', stroke: '#34d399' };
  if (state.currentNode === id) return { fill: '#78350f', stroke: '#fbbf24' };
  if (state.frontier.includes(id)) return { fill: '#0c4a6e', stroke: '#38bdf8' };
  if (state.visited.includes(id)) return { fill: '#312e81', stroke: '#818cf8' };
  if (id === target) return { fill: '#1e293b', stroke: '#34d399' };
  return { fill: '#0f172a', stroke: '#475569' };
}

function GraphCanvasSvg({ scenario, state, target }: { scenario: GraphScenario; state: GraphSnapshot; target: string }) {
  const byId = new Map<string, GraphNode>(scenario.nodes.map((n) => [n.id, n]));
  return (
    <div className="overflow-x-auto rounded-lg bg-slate-950/70">
      <svg viewBox="0 0 640 245" className="h-56 w-full min-w-[460px] sm:h-60 sm:min-w-0">
      <defs>
        <marker id="graph-arrow" viewBox="0 0 10 10" refX="32" refY="5" markerUnits="userSpaceOnUse" markerWidth="10" markerHeight="10" orient="auto-start-reverse">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#94a3b8" />
        </marker>
      </defs>
      {scenario.edges.map((edge, idx) => {
        const a = byId.get(edge.from);
        const b = byId.get(edge.to);
        if (!a || !b) return null;
        const onPath = edgeOnPath(edge, state.path, scenario.directed);
        const active = isEdgeActive(edge, state.activeEdge, scenario.directed);
        const stroke = onPath ? '#34d399' : active ? '#38bdf8' : '#334155';
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2 - 7;
        return (
          <g key={`e-${idx}`}>
            <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={stroke} strokeWidth={onPath || active ? 3 : 1.75} markerEnd={scenario.directed ? 'url(#graph-arrow)' : undefined} />
            <text x={mx} y={my} textAnchor="middle" fill={onPath ? '#6ee7b7' : '#94a3b8'} fontSize={10} fontFamily="monospace">{edge.weight}</text>
          </g>
        );
      })}
      {scenario.nodes.map((node) => {
        const c = nodeColors(node.id, state, target);
        return (
          <g key={node.id} data-testid={`graph-node-${node.id}`}>
            <circle cx={node.x} cy={node.y} r={22} fill={c.fill} stroke={c.stroke} strokeWidth={2.2} />
            <text x={node.x} y={node.y + 4} textAnchor="middle" fill="#f8fafc" fontSize={11} fontFamily="monospace" fontWeight={600}>{node.label}</text>
          </g>
        );
      })}
    </svg>
    </div>
  );
}

function FrontierStrip({ algorithm, scenario, state }: { algorithm: GraphAlgorithm; scenario: GraphScenario; state: GraphSnapshot }) {
  const label = algorithm === 'bfs' ? 'FIFO Queue' : algorithm === 'dfs' ? 'LIFO Stack' : 'Min-Heap PQ';
  return (
    <div className="space-y-2 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div data-testid="graph-frontier" className="flex flex-wrap items-center gap-1.5 font-mono">
          <span className="font-semibold text-sky-300">{label}:</span>
          {state.frontier.length === 0 ? (
            <span className="text-slate-500">empty</span>
          ) : (
            state.frontier.map((id, i) => (
              <span key={`${id}-${i}`} className="rounded border border-sky-500/40 bg-sky-950/50 px-2 py-0.5 text-sky-200">{id}</span>
            ))
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5 font-mono">
          <span className="font-semibold text-indigo-300">{algorithm === 'dijkstra' ? 'Settled:' : 'Visited:'}</span>
          <span className="text-slate-300">{state.visited.join(' → ') || 'none'}</span>
        </div>
      </div>
      {algorithm === 'dijkstra' && (
        <div data-testid="graph-distances" className="flex flex-wrap items-center gap-1.5 border-t border-slate-800/80 pt-2 font-mono">
          <span className="font-semibold text-emerald-300">dist[v]:</span>
          {scenario.nodes.map((node) => (
            <span key={node.id} className="rounded border border-slate-700 bg-slate-950 px-2 py-0.5 text-slate-200">
              {node.id}:{state.distances[node.id] ?? '∞'}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

interface GraphControlsProps {
  algorithm: GraphAlgorithm;
  scenario: GraphScenario;
  start: string;
  target: string;
  complexity: string;
  onAlgorithm: (a: GraphAlgorithm) => void;
  onStart: (id: string) => void;
  onTarget: (id: string) => void;
}

function GraphControls(p: GraphControlsProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/80 p-3 sm:p-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg border border-slate-700 bg-slate-950 p-0.5">
          {(['bfs', 'dfs', 'dijkstra'] as const).map((id) => (
            <button key={id} type="button" onClick={() => p.onAlgorithm(id)} className={`rounded-md px-3 py-1 text-xs font-medium transition ${p.algorithm === id ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:text-white'}`}>
              {id === 'dijkstra' ? 'Dijkstra' : id.toUpperCase()}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-1.5 text-xs text-slate-300">
          <span>Start</span>
          <select aria-label="Start node" value={p.start} onChange={(e) => p.onStart(e.target.value)} className="rounded-md border border-slate-700 bg-slate-800 px-2 py-1 font-mono text-slate-100">
            {p.scenario.nodes.map((n) => <option key={n.id} value={n.id}>{n.label}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-1.5 text-xs text-slate-300">
          <span>Target</span>
          <select aria-label="Target node" value={p.target} onChange={(e) => p.onTarget(e.target.value)} className="rounded-md border border-slate-700 bg-slate-800 px-2 py-1 font-mono text-slate-100">
            {p.scenario.nodes.map((n) => <option key={n.id} value={n.id}>{n.label}</option>)}
          </select>
        </label>
      </div>
      <span className="rounded-md bg-slate-800 px-2.5 py-1 font-mono text-xs text-indigo-300">
        {p.scenario.directed ? 'Directed' : 'Undirected'} · {p.complexity}
      </span>
    </div>
  );
}

export function GraphView() {
  const [algorithm, setAlgorithm] = useState<GraphAlgorithm>('bfs');
  const [scenarioId, setScenarioId] = useState<GraphScenarioId>('city');
  const scenario = GRAPH_SCENARIOS.find((s) => s.id === scenarioId) ?? GRAPH_SCENARIOS[0];
  const [start, setStart] = useState(scenario.defaultStart);
  const [target, setTarget] = useState(scenario.defaultTarget);
  const [stepIndex, setStepIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speedMs, setSpeedMs] = useState(DEFAULT_SPEED_MS);

  const trace = useMemo(() => {
    if (algorithm === 'bfs') return generateBfsTrace(scenario, start, target);
    if (algorithm === 'dfs') return generateDfsTrace(scenario, start, target);
    const res = generateDijkstraTrace(scenario, start, target);
    return res.ok ? res.trace : generateBfsTrace(scenario, start, target);
  }, [algorithm, scenario, start, target]);
  const current = trace.steps[Math.min(stepIndex, trace.steps.length - 1)];
  const resetPlayback = () => { setIsPlaying(false); setStepIndex(0); };
  const selectScenario = (id: string) => {
    const next = GRAPH_SCENARIOS.find((s) => s.id === id) ?? GRAPH_SCENARIOS[0];
    setScenarioId(next.id);
    setStart(next.defaultStart);
    setTarget(next.defaultTarget);
    resetPlayback();
  };
  const copy = BANNER_COPY[algorithm];

  return (
    <div className="space-y-4">
      <ProblemBanner testId="graph-guide" title={copy.title} realWorldUses={copy.realWorld} goal={copy.goal} whenToUse={copy.whenToUse} howToRead={copy.howToRead} scenarios={GRAPH_SCENARIOS} activeScenarioId={scenarioId} onSelectScenario={selectScenario} />
      <GraphControls algorithm={algorithm} scenario={scenario} start={start} target={target} complexity={trace.complexity.time} onAlgorithm={(a) => { setAlgorithm(a); resetPlayback(); }} onStart={(id) => { setStart(id); resetPlayback(); }} onTarget={(id) => { setTarget(id); resetPlayback(); }} />
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 space-y-3 sm:p-4">
        <GraphCanvasSvg scenario={scenario} state={current.state} target={target} />
        <FrontierStrip algorithm={algorithm} scenario={scenario} state={current.state} />
      </div>
      <CodePanel key={algorithm} template={GRAPH_CODE[algorithm]} activeLineId={activeGraphLine(algorithm, current.state, current.description)} />
      <PlaybackControls stepIndex={stepIndex} totalSteps={trace.steps.length} isPlaying={isPlaying} speedMs={speedMs} narration={current.description} onStepChange={setStepIndex} onPlayingChange={setIsPlaying} onSpeedChange={setSpeedMs} />
    </div>
  );
}
