import { useState } from 'react';
import {
  LRU_SCENARIOS, MAX_LRU_CAPACITY, MIN_LRU_CAPACITY,
  createEmptyLruState, generateLruGetTrace, generateLruPutTrace, generateLruScenarioTrace,
  type LruSnapshot,
} from '../engine/lruCache';
import { LRU_CODE, activeLruLine } from '../engine/pseudocode';
import { DEFAULT_SPEED_MS, clampStepIndex } from '../engine/trace';
import { CodePanel } from './CodePanel';
import { PlaybackControls } from './PlaybackControls';
import { ProblemBanner } from './ProblemBanner';

function LruDiagram({ state }: { state: LruSnapshot }) {
  const totalReq = state.hits + state.misses;
  const hitRate = totalReq > 0 ? Math.round((state.hits / totalReq) * 100) : 0;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-slate-200">Synced Hash Map + Doubly Linked List ({state.order.length}/{state.capacity})</span>
        <span data-testid="hit-miss-badge" className="rounded border border-indigo-500/30 bg-indigo-950/60 px-2.5 py-0.5 font-mono text-[11px] text-indigo-200">
          Hits: {state.hits} · Misses: {state.misses} ({hitRate}%) · Evictions: {state.evictions}
        </span>
      </div>
      <div className="grid gap-3 md:grid-cols-[230px_1fr]">
        <div data-testid="lru-map" className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-1.5 text-xs">
          <div className="font-semibold text-sky-300">Hash Map (key → node)</div>
          {state.mapEntries.length === 0 ? <p className="text-slate-500 font-mono text-[11px]">{'{ empty }'}</p> : state.mapEntries.map((e) => (
            <div key={e.key} className={`flex items-center justify-between rounded border px-2 py-1 font-mono text-[11px] ${state.activeKey === e.key ? 'border-amber-400/70 bg-amber-950/40 text-amber-100' : 'border-slate-800 bg-slate-900 text-slate-300'}`}>
              <span className="truncate">{e.key}</span><span className="shrink-0 pl-2 text-sky-300">→ {e.nodeId}</span>
            </div>
          ))}
        </div>
        <div data-testid="lru-dll" className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-emerald-300">Doubly Linked List (MRU ↔ LRU)</span>
            {state.evictedKey && <span className="rounded bg-rose-950/70 border border-rose-500/40 px-2 py-0.5 font-mono text-[11px] text-rose-200">Evicted: {state.evictedKey}</span>}
          </div>
          {state.order.length === 0 ? <p className="text-slate-500 font-mono text-[11px]">HEAD ↔ TAIL (empty)</p> : (
            <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
              <span className="rounded bg-emerald-950/80 px-1.5 py-0.5 text-[10px] text-emerald-300">MRU</span>
              {state.order.map((node, idx) => (
                <div key={node.key} className="flex items-center gap-1.5">
                  <div className={`rounded-lg border px-2.5 py-1.5 ${state.activeKey === node.key ? 'border-amber-400 bg-amber-950/50 text-amber-100' : idx === state.order.length - 1 ? 'border-rose-500/40 bg-slate-900 text-slate-200' : 'border-slate-700 bg-slate-900 text-slate-200'}`}>
                    <div className="text-[10px] text-slate-400">{node.nodeId}</div>
                    <div className="font-semibold">{node.key}</div>
                    <div className="text-[10px] text-emerald-300">{node.value}</div>
                  </div>
                  {idx < state.order.length - 1 && <span className="text-slate-500">↔</span>}
                </div>
              ))}
              <span className="rounded bg-rose-950/80 px-1.5 py-0.5 text-[10px] text-rose-300">LRU</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface LruControlsProps {
  capacity: number; keyInput: string; valInput: string; statusMessage: string | null;
  onCap: (c: number) => void; onKey: (v: string) => void; onVal: (v: string) => void; onGet: () => void; onPut: () => void;
}

function LruControls(p: LruControlsProps) {
  const caps = Array.from({ length: MAX_LRU_CAPACITY - MIN_LRU_CAPACITY + 1 }, (_, i) => MIN_LRU_CAPACITY + i);
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <label className="flex items-center gap-1.5 text-slate-300">
        Capacity
        <select aria-label="Cache capacity" value={p.capacity} onChange={(e) => p.onCap(Number(e.target.value))} className="rounded-md border border-slate-700 bg-slate-800 px-2 py-1 text-slate-100">
          {caps.map((c) => <option key={c} value={c}>{c} slots</option>)}
        </select>
      </label>
      <input aria-label="Cache key" value={p.keyInput} onChange={(e) => p.onKey(e.target.value)} placeholder="e.g. /users/1" className="min-w-28 flex-1 rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100 sm:w-32 sm:flex-none sm:py-1" />
      <input aria-label="Cache value" value={p.valInput} onChange={(e) => p.onVal(e.target.value)} placeholder="e.g. 200 OK" className="min-w-24 flex-1 rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100 sm:w-28 sm:flex-none sm:py-1" />
      <button type="button" onClick={p.onPut} className="rounded-md bg-indigo-600 px-3 py-1.5 font-medium text-white hover:bg-indigo-500 sm:px-2.5 sm:py-1">Put</button>
      <button type="button" onClick={p.onGet} className="rounded-md border border-emerald-500/40 bg-emerald-950/40 px-3 py-1.5 font-medium text-emerald-200 hover:bg-emerald-900/50 sm:px-2.5 sm:py-1">Get</button>
      {p.statusMessage && <span className="text-amber-300">{p.statusMessage}</span>}
    </div>
  );
}

export function LruCacheView() {
  const init = LRU_SCENARIOS[0];
  const [scenarioId, setScenarioId] = useState(init.id);
  const [keyInput, setKeyInput] = useState('');
  const [valInput, setValInput] = useState('');
  const [trace, setTrace] = useState(() => generateLruScenarioTrace(init));
  const [stepIndex, setStepIndex] = useState(trace.steps.length - 1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speedMs, setSpeedMs] = useState(DEFAULT_SPEED_MS);
  const safeIdx = clampStepIndex(stepIndex, trace.steps.length);
  const step = trace.steps[safeIdx];
  const latestState = trace.steps[trace.steps.length - 1].state;

  const runTrace = (next: ReturnType<typeof generateLruScenarioTrace>) => { setTrace(next); setStepIndex(next.steps.length - 1); setIsPlaying(false); };
  const selectScenario = (id: string) => { const sc = LRU_SCENARIOS.find((s) => s.id === id) ?? init; setScenarioId(sc.id); runTrace(generateLruScenarioTrace(sc)); };
  const handleCap = (cap: number) => {
    const empty = createEmptyLruState(cap);
    runTrace({ algorithm: 'LRU Cache', complexity: { time: 'O(1) get / put', space: 'O(capacity)' }, steps: [{ index: 0, state: empty, description: `Reset LRU Cache with capacity = ${cap}.` }] });
  };

  return (
    <div className="space-y-4">
      <ProblemBanner testId="lru-banner" title="LRU Cache (Hash Map + Doubly Linked List)" realWorldUses="Redis allkeys-lru, CDN edge caches, OS page caches, browser disk cache" goal="Serve get(key) and put(key, val) in strict O(1) time by pairing a Hash Map for instant node lookup with a Doubly Linked List for O(1) MRU promotion and LRU tail eviction." whenToUse="Use when memory is bounded and recent temporal locality dominates (hot keys are likely to be read again soon), so cold tail entries should be evicted automatically." howToRead="Left = Hash Map (key → DLL node pointer), Right = Doubly Linked List ordered MRU head → LRU tail; amber = active key, rose border = next eviction victim." scenarios={LRU_SCENARIOS} activeScenarioId={scenarioId} onSelectScenario={selectScenario} />
      <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 space-y-3 sm:p-4">
        <LruControls capacity={latestState.capacity} keyInput={keyInput} valInput={valInput} statusMessage={step.state.statusMessage} onCap={handleCap} onKey={setKeyInput} onVal={setValInput} onGet={() => runTrace(generateLruGetTrace(latestState, keyInput))} onPut={() => runTrace(generateLruPutTrace(latestState, keyInput, valInput))} />
        <LruDiagram state={step.state} />
      </section>
      <PlaybackControls stepIndex={safeIdx} totalSteps={trace.steps.length} isPlaying={isPlaying} speedMs={speedMs} narration={step.description} onStepChange={setStepIndex} onPlayingChange={setIsPlaying} onSpeedChange={setSpeedMs} />
      <CodePanel template={LRU_CODE} activeLineId={activeLruLine(step.state)} />
    </div>
  );
}
