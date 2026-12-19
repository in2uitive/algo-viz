import { type FormEvent, useState } from 'react';
import {
  HEAP_SCENARIOS,
  MAX_HEAP_SIZE,
  parseHeapArray,
  parseHeapValue,
  runHeapifyTrace,
  runHeapPopTrace,
  runHeapPushTrace,
  runHeapScenarioTrace,
  type HeapKind,
  type HeapScenarioId,
  type HeapSnapshot,
} from '../engine/heap';
import { activeHeapLine, HEAP_CODE } from '../engine/pseudocode';
import { DEFAULT_SPEED_MS, type TraceResult } from '../engine/trace';
import { CodePanel } from './CodePanel';
import { PlaybackControls } from './PlaybackControls';
import { ProblemBanner } from './ProblemBanner';

function nodeCoords(index: number): { x: number; y: number } {
  const level = Math.floor(Math.log2(index + 1));
  const offset = index - (2 ** level - 1);
  return { x: ((offset + 0.5) / 2 ** level) * 640, y: 34 + level * 58 };
}

function nodeTone(idx: number, state: HeapSnapshot): { fill: string; stroke: string; cell: string } {
  if (state.swapIndices.includes(idx)) return { fill: '#881337', stroke: '#fb7185', cell: 'border-rose-400 bg-rose-950/70 text-rose-100' };
  if (state.compareIndices.includes(idx)) return { fill: '#0c4a6e', stroke: '#38bdf8', cell: 'border-sky-400 bg-sky-950/70 text-sky-100' };
  if (state.activeIndex === idx) return { fill: '#312e81', stroke: '#818cf8', cell: 'border-indigo-400 bg-indigo-950/70 text-indigo-100' };
  return { fill: '#0f172a', stroke: '#475569', cell: 'border-slate-800 bg-slate-950/70 text-slate-200' };
}

function HeapTreeSvg({ state }: { state: HeapSnapshot }) {
  if (state.values.length === 0) {
    return <div className="flex h-48 items-center justify-center rounded-lg bg-slate-950/70 font-mono text-xs text-slate-500">Heap is empty — push a value or choose a scenario</div>;
  }
  return (
    <div className="overflow-x-auto rounded-lg bg-slate-950/70">
      <svg viewBox="0 0 640 245" className="h-52 w-full min-w-[460px] sm:h-56 sm:min-w-0">
      {state.values.map((_, idx) => {
        if (idx === 0) return null;
        const p = nodeCoords(Math.floor((idx - 1) / 2));
        const c = nodeCoords(idx);
        const hi = state.swapIndices.includes(idx) && state.swapIndices.includes(Math.floor((idx - 1) / 2));
        return <line key={`e-${idx}`} x1={p.x} y1={p.y} x2={c.x} y2={c.y} stroke={hi ? '#fb7185' : '#334155'} strokeWidth={hi ? 2.5 : 1.5} />;
      })}
      {state.values.map((val, idx) => {
        const { x, y } = nodeCoords(idx);
        const tone = nodeTone(idx, state);
        return (
          <g key={`n-${idx}`} data-testid={`heap-tree-node-${idx}`}>
            <circle cx={x} cy={y} r={18} fill={tone.fill} stroke={tone.stroke} strokeWidth={2} />
            <text x={x} y={y + 4} textAnchor="middle" fill="#f8fafc" fontSize={12} fontFamily="monospace" fontWeight={600}>{val}</text>
            <text x={x} y={y + 30} textAnchor="middle" fill="#64748b" fontSize={10} fontFamily="monospace">[{idx}]</text>
          </g>
        );
      })}
    </svg>
    </div>
  );
}

function HeapArrayStrip({ state }: { state: HeapSnapshot }) {
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-slate-300">Backing Array (0-based)</span>
        <span data-testid="heap-formula" className="rounded-md border border-slate-800 bg-slate-950 px-2.5 py-0.5 font-mono text-sky-300">
          {state.formula || 'parent=(i-1)//2 · left=2i+1 · right=2i+2'}
        </span>
      </div>
      <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-8 md:grid-cols-10">
        {state.values.map((val, idx) => (
          <div key={idx} data-testid={`heap-array-${idx}`} className={`rounded-lg border px-2 py-1.5 text-center font-mono transition ${nodeTone(idx, state).cell}`}>
            <div className="text-xs font-semibold">{val}</div>
            <div className="text-[10px] text-slate-400">[{idx}]</div>
          </div>
        ))}
      </div>
    </div>
  );
}

interface HeapControlsProps {
  kind: HeapKind;
  pushInput: string;
  heapifyInput: string;
  size: number;
  poppedValue: number | null;
  error: string | null;
  onKindChange: (kind: HeapKind) => void;
  onPushInput: (v: string) => void;
  onHeapifyInput: (v: string) => void;
  onPush: () => void;
  onPop: () => void;
  onHeapify: (e: FormEvent) => void;
}

function HeapControls(p: HeapControlsProps) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3 space-y-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-700 bg-slate-950 p-0.5">
            {(['min', 'max'] as const).map((k) => (
              <button key={k} type="button" onClick={() => p.onKindChange(k)} className={`rounded-md px-3 py-1 text-xs font-medium transition ${p.kind === k ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:text-white'}`}>
                {k === 'min' ? 'Min-Heap' : 'Max-Heap'}
              </button>
            ))}
          </div>
          <input type="text" aria-label="Push value" value={p.pushInput} onChange={(e) => p.onPushInput(e.target.value)} placeholder="Value" className="w-24 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-sm font-mono text-slate-100" />
          <button type="button" onClick={p.onPush} className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500">Push</button>
          <button type="button" onClick={p.onPop} className="rounded-lg border border-rose-500/40 bg-rose-950/60 px-3 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-900/60">Pop Root</button>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
          <span className="rounded-md bg-slate-800 px-2.5 py-1 text-indigo-300">Size: {p.size}/{MAX_HEAP_SIZE}</span>
          {p.poppedValue !== null && <span className="rounded-md border border-emerald-500/40 bg-emerald-950/60 px-2.5 py-1 text-emerald-200">Popped: {p.poppedValue}</span>}
        </div>
      </div>
      <form onSubmit={p.onHeapify} className="flex items-center gap-2">
        <input type="text" aria-label="Heapify array" value={p.heapifyInput} onChange={(e) => p.onHeapifyInput(e.target.value)} placeholder="40, 15, 30, 50, 20, 10" className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm font-mono text-slate-100" />
        <button type="submit" className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700">Heapify</button>
      </form>
      {p.error && <p role="alert" className="text-xs text-rose-400">{p.error}</p>}
    </div>
  );
}

export function HeapView() {
  const [kind, setKind] = useState<HeapKind>('min');
  const [scenarioId, setScenarioId] = useState<HeapScenarioId>('scheduler');
  const [session, setSession] = useState<{ trace: TraceResult<HeapSnapshot>; values: readonly number[] }>(() => {
    const p = runHeapScenarioTrace('min', 'scheduler');
    return { trace: p.trace, values: p.finalValues };
  });
  const [pushInput, setPushInput] = useState('5');
  const [heapifyInput, setHeapifyInput] = useState('40, 15, 30, 50, 20, 10');
  const [error, setError] = useState<string | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speedMs, setSpeedMs] = useState(DEFAULT_SPEED_MS);

  const current = session.trace.steps[Math.min(stepIndex, session.trace.steps.length - 1)];
  const setRun = (trace: TraceResult<HeapSnapshot>, values: readonly number[]) => {
    setSession({ trace, values });
    setError(null);
    setIsPlaying(false);
    setStepIndex(0);
  };
  const loadScenario = (nextKind: HeapKind, nextId: HeapScenarioId) => {
    const sc = HEAP_SCENARIOS.find((s) => s.id === nextId) ?? HEAP_SCENARIOS[0];
    const p = runHeapScenarioTrace(nextKind, nextId);
    setKind(nextKind);
    setScenarioId(nextId);
    setPushInput(String(sc.pushNext));
    setHeapifyInput(sc.values.join(', '));
    setRun(p.trace, p.finalValues);
  };
  const handlePush = () => {
    const parsed = parseHeapValue(pushInput);
    if (!parsed.ok) { setError(parsed.error); return; }
    const res = runHeapPushTrace(session.values, parsed.value, kind);
    if (!res.ok) { setError(res.error); return; }
    setRun(res.trace, res.finalValues);
  };
  const handlePop = () => {
    const res = runHeapPopTrace(session.values, kind);
    if (!res.ok) { setError(res.error); return; }
    setRun(res.trace, res.finalValues);
  };
  const handleHeapify = (e: FormEvent) => {
    e.preventDefault();
    const parsed = parseHeapArray(heapifyInput);
    if (!parsed.ok) { setError(parsed.error); return; }
    const res = runHeapifyTrace(parsed.values, kind);
    if (!res.ok) { setError(res.error); return; }
    setRun(res.trace, res.finalValues);
  };

  return (
    <div className="space-y-4">
      <ProblemBanner
        testId="heap-guide"
        title={kind === 'min' ? 'Binary Min-Heap (Priority Queue)' : 'Binary Max-Heap (Priority Queue)'}
        realWorldUses="Task/timer schedulers, Top-K streaming alerts, Dijkstra shortest path, ER triage"
        goal={<>Maintain the {kind === 'min' ? 'smallest' : 'largest'} element at root <span className="font-mono text-slate-100">arr[0]</span> with <span className="font-mono text-sky-300">O(log n)</span> push/pop and <span className="font-mono text-sky-300">O(n)</span> bottom-up heapify.</>}
        whenToUse="Use when you repeatedly need the next smallest/largest item or Top-K from a changing stream (O(1) peek, O(log n) update) without sorting everything. Avoid when you need fast arbitrary key lookup (O(n)) or sorted range scans."
        howToRead="Every tree node [i] maps directly to backing array index i: parent=(i-1)//2, left=2i+1, right=2i+2. Sky = comparing, rose = swapping."
        scenarios={HEAP_SCENARIOS}
        activeScenarioId={scenarioId}
        onSelectScenario={(id) => loadScenario(kind, id as HeapScenarioId)}
      />
      <HeapControls kind={kind} pushInput={pushInput} heapifyInput={heapifyInput} size={current.state.values.length} poppedValue={current.state.poppedValue} error={error} onKindChange={(k) => loadScenario(k, scenarioId)} onPushInput={setPushInput} onHeapifyInput={setHeapifyInput} onPush={handlePush} onPop={handlePop} onHeapify={handleHeapify} />
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 space-y-4 sm:p-4">
        <HeapTreeSvg state={current.state} />
        <HeapArrayStrip state={current.state} />
      </div>
      <CodePanel key={current.state.op} template={HEAP_CODE[current.state.op]} activeLineId={activeHeapLine(current.state, current.description)} />
      <PlaybackControls stepIndex={stepIndex} totalSteps={session.trace.steps.length} isPlaying={isPlaying} speedMs={speedMs} narration={current.description} onStepChange={setStepIndex} onPlayingChange={setIsPlaying} onSpeedChange={setSpeedMs} />
    </div>
  );
}
