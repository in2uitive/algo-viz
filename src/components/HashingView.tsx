import { useState } from 'react';
import {
  createHashTableState,
  HASH_SCENARIOS,
  LOAD_FACTOR_THRESHOLD,
  runHashOperationTrace,
  runHashPresetTrace,
  type HashMode,
  type HashOperation,
  type HashScenarioId,
  type HashSnapshot,
  type HashSlot,
} from '../engine/hashing';
import { activeHashingLine, HASHING_CODE } from '../engine/pseudocode';
import { DEFAULT_SPEED_MS, type TraceResult } from '../engine/trace';
import { CodePanel } from './CodePanel';
import { PlaybackControls } from './PlaybackControls';

function HashingGuide({ mode, scenarioId, onSelectScenario }: { mode: HashMode; scenarioId: HashScenarioId; onSelectScenario: (id: HashScenarioId) => void }) {
  const scenario = HASH_SCENARIOS.find((s) => s.id === scenarioId) ?? HASH_SCENARIOS[0];
  const strategyNote =
    mode === 'chaining'
      ? 'Separate Chaining: colliding keys are appended to a linked list inside the same bucket (k1 → k2).'
      : 'Linear Probing: on collision, scan forward slot-by-slot for the next open index. Deletes leave a TOMBSTONE so lookups past that slot still find probed keys.';
  return (
    <section data-testid="hashing-guide" className="rounded-xl border border-indigo-500/25 bg-indigo-950/20 px-4 py-3 text-xs leading-relaxed text-slate-300 space-y-1.5">
      <p>
        <span className="font-semibold text-indigo-300">Goal &amp; Real-world uses:</span> Powers{' '}
        <span className="text-slate-100">Redis/Memcached caches, DB hash indexes, URL shorteners, and DNS caches</span> in{' '}
        <span className="font-mono text-slate-100">O(1)</span> average time via{' '}
        <span className="font-mono text-sky-300">hash(key) % buckets</span> (resizing &amp; rehashing above load <span className="font-mono text-amber-300">0.75</span>).
      </p>
      <p><span className="font-semibold text-sky-300">Collision rule:</span> {strategyNote}</p>
      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        <span className="font-semibold text-slate-300">Real-world demos:</span>
        {HASH_SCENARIOS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelectScenario(item.id)}
            className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
              scenarioId === item.id ? 'bg-indigo-600 text-white' : 'border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
            }`}
          >
            {item.label}
          </button>
        ))}
        <span className="font-mono text-[11px] text-slate-400">{scenario.summary}</span>
      </div>
    </section>
  );
}

function BucketCard({ index, slot, active, probed }: { index: number; slot: HashSlot; active: boolean; probed: boolean }) {
  const border = active ? 'border-indigo-400 bg-indigo-950/50 ring-1 ring-indigo-400/50' : probed ? 'border-sky-500/60 bg-sky-950/30' : 'border-slate-800 bg-slate-950/70';
  return (
    <div className={`flex items-center gap-3 rounded-lg border px-3 py-2 transition ${border}`}>
      <span className="w-7 shrink-0 rounded bg-slate-800 py-0.5 text-center font-mono text-xs text-slate-300">[{index}]</span>
      <div className="flex flex-wrap items-center gap-1.5 min-h-6">
        {slot.entries.map((entry, idx) => (
          <span key={entry.key} className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-950/50 px-2 py-0.5 font-mono text-xs text-emerald-200">
            {idx > 0 && <span className="text-slate-500">→</span>}
            {entry.key}: <span className="text-emerald-400">{entry.value}</span>
          </span>
        ))}
        {slot.entries.length === 0 && slot.tombstone && <span className="rounded-md border border-amber-500/40 bg-amber-950/50 px-2 py-0.5 font-mono text-[11px] text-amber-300">TOMBSTONE</span>}
        {slot.entries.length === 0 && !slot.tombstone && <span className="font-mono text-xs text-slate-600">empty</span>}
      </div>
    </div>
  );
}

function BucketBoard({ snapshot }: { snapshot: HashSnapshot }) {
  const { table } = snapshot;
  const loadFactor = table.size / table.capacity;
  const loadPct = Math.min(100, Math.round(loadFactor * 100));
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span data-testid="hash-calc" className={`rounded-md border px-2.5 py-1 font-mono ${snapshot.rehashing ? 'bg-amber-950/80 text-amber-200 border-amber-500/40' : 'bg-slate-950 text-sky-300 border-slate-800'}`}>
          {snapshot.hashCalc || 'Ready — run an operation or step through the workload'}
        </span>
        <div className="flex items-center gap-2">
          <span className="text-slate-400">Threshold 0.75</span>
          <div className="h-2 w-28 overflow-hidden rounded-full bg-slate-800">
            <div style={{ width: `${loadPct}%` }} className={`h-full transition-all ${loadFactor > LOAD_FACTOR_THRESHOLD ? 'bg-amber-400' : 'bg-indigo-500'}`} />
          </div>
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {table.slots.map((slot, idx) => (
          <BucketCard key={idx} index={idx} slot={slot} active={snapshot.activeBucket === idx} probed={snapshot.probedBuckets.includes(idx)} />
        ))}
      </div>
    </div>
  );
}

export function HashingView() {
  const [mode, setMode] = useState<HashMode>('chaining');
  const [scenarioId, setScenarioId] = useState<HashScenarioId>('gateway');
  const [session, setSession] = useState<{ trace: TraceResult<HashSnapshot>; table: HashSnapshot['table'] }>(() => {
    const preset = runHashPresetTrace('chaining', 'gateway');
    return { trace: preset.trace, table: preset.finalState };
  });
  const [keyText, setKeyText] = useState('token');
  const [valText, setValText] = useState('v1');
  const [error, setError] = useState<string | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speedMs, setSpeedMs] = useState(DEFAULT_SPEED_MS);

  const current = session.trace.steps[Math.min(stepIndex, session.trace.steps.length - 1)];
  const { table } = current.state;
  const loadFactor = table.size / table.capacity;

  const setNewSession = (trace: TraceResult<HashSnapshot>, nextTable: HashSnapshot['table']) => {
    setSession({ trace, table: nextTable }); setError(null); setIsPlaying(false); setStepIndex(0);
  };
  const loadScenario = (nextMode: HashMode, nextScenario: HashScenarioId) => {
    const p = runHashPresetTrace(nextMode, nextScenario);
    setMode(nextMode); setScenarioId(nextScenario); setNewSession(p.trace, p.finalState);
  };
  const switchMode = (next: HashMode) => loadScenario(next, scenarioId);
  const runOp = (type: HashOperation['type']) => {
    const op: HashOperation = type === 'insert' ? { type, key: keyText, value: valText } : { type, key: keyText };
    const result = runHashOperationTrace(session.table, op);
    if (!result.ok) { setError(result.error); return; }
    setNewSession(result.trace, result.finalState);
  };
  const resetEmpty = () => {
    const empty = createHashTableState(mode, 4);
    setNewSession({ algorithm: session.trace.algorithm, complexity: session.trace.complexity, steps: [{ index: 0, description: 'Cleared hash table (capacity 4).', state: { table: empty, activeBucket: null, probedBuckets: [], hashCalc: '', rehashing: false } }] }, empty);
  };

  return (
    <div className="space-y-4">
      <HashingGuide mode={mode} scenarioId={scenarioId} onSelectScenario={(id) => loadScenario(mode, id)} />
      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-700 bg-slate-950 p-0.5">
              {(['chaining', 'probing'] as const).map((m) => (
                <button key={m} type="button" onClick={() => switchMode(m)} className={`rounded-md px-3 py-1 text-xs font-medium transition ${mode === m ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:text-white'}`}>
                  {m === 'chaining' ? 'Separate Chaining' : 'Linear Probing'}
                </button>
              ))}
            </div>
            <button type="button" onClick={() => switchMode(mode)} className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-700">Preset Workload</button>
            <button type="button" onClick={resetEmpty} className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-700">Clear</button>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
            <span data-testid="hash-capacity" className="rounded-md bg-slate-800 px-2.5 py-1 text-slate-200">Buckets: {table.capacity}</span>
            <span data-testid="load-factor" className={`rounded-md px-2.5 py-1 ${loadFactor > LOAD_FACTOR_THRESHOLD ? 'bg-amber-950 text-amber-300' : 'bg-slate-800 text-indigo-300'}`}>
              Load: {table.size}/{table.capacity} ({loadFactor.toFixed(2)})
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input type="text" aria-label="Hash key" value={keyText} onChange={(e) => setKeyText(e.target.value)} placeholder="Key (e.g. token)" className="w-40 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm font-mono text-slate-100" />
          <input type="text" aria-label="Hash value" value={valText} onChange={(e) => setValText(e.target.value)} placeholder="Value" className="w-32 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm font-mono text-slate-100" />
          <button type="button" onClick={() => runOp('insert')} className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500">Insert</button>
          <button type="button" onClick={() => runOp('search')} className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700">Search</button>
          <button type="button" onClick={() => runOp('delete')} className="rounded-lg border border-rose-500/40 bg-rose-950/60 px-3 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-900/60">Delete</button>
        </div>
        {error && <p role="alert" className="text-xs text-rose-400">{error}</p>}
      </div>
      <BucketBoard snapshot={current.state} />
      <CodePanel key={mode} template={HASHING_CODE[mode]} activeLineId={activeHashingLine(mode, current.state, current.description)} />
      <PlaybackControls stepIndex={stepIndex} totalSteps={session.trace.steps.length} isPlaying={isPlaying} speedMs={speedMs} narration={current.description} onStepChange={setStepIndex} onPlayingChange={setIsPlaying} onSpeedChange={setSpeedMs} />
    </div>
  );
}
