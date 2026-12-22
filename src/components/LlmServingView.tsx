import { useMemo, useState } from 'react';
import { SERVING_SCENARIOS, generateServingTrace, type BatchingMode, type ServingRun, type ServingScenario, type ServingSnapshot, type ServingTick } from '../engine/llmServing';
import { LLM_SERVING_CODE } from '../engine/pseudocode';
import { DEFAULT_SPEED_MS, clampStepIndex } from '../engine/trace';
import { CodePanel } from './CodePanel';
import { PlaybackControls } from './PlaybackControls';
import { ProblemBanner } from './ProblemBanner';

const MODES = [{ id: 'static', label: 'Static' }, { id: 'continuous', label: 'Continuous' }] as const;
const REQUEST_COLOR: Readonly<Record<string, string>> = { A: 'bg-sky-700', B: 'bg-amber-700', C: 'bg-emerald-700', D: 'bg-violet-700', E: 'bg-slate-600', F: 'bg-fuchsia-800' };
const PANEL = 'rounded-xl border border-slate-800 bg-slate-950/70';

// pending: chosen for the current tick, but that tick has not run yet.
function Cell({ tick, slot, pending }: { tick: ServingTick | undefined; slot: number; pending: boolean }) {
  const id = tick?.slots[slot];
  const wasted = id === null && !pending && Boolean(tick?.waiting.length);
  return <td className={`h-6 rounded font-semibold ${id ? `text-white ${REQUEST_COLOR[id]}` : wasted ? 'bg-rose-950 text-rose-300' : 'bg-slate-900'} ${pending ? 'opacity-60' : ''}`}>{id ?? (wasted ? '×' : '')}</td>;
}

function Timeline({ state, columns }: { state: ServingSnapshot; columns: number }) {
  const current = state.phase === 'done' ? -1 : state.ticks.length - 1;
  const numbers = Array.from({ length: columns }, (_, i) => i);
  return (
    <div data-testid="serving-timeline" className={`overflow-x-auto p-2 sm:p-2.5 ${PANEL}`}>
      <table className="w-full table-fixed border-separate border-spacing-0.5 text-center font-mono text-[10px]">
        <thead>
          <tr className="text-slate-500"><th className="w-11 text-left font-normal">tick</th>{numbers.map((t) => <th key={t} className={t === current ? 'text-amber-300' : 'font-normal'}>{t + 1}</th>)}</tr>
        </thead>
        <tbody>
          {state.ticks[0]?.slots.map((_, slot) => (
            <tr key={slot}>
              <th className="whitespace-nowrap text-left font-normal text-slate-400">slot {slot + 1}</th>
              {numbers.map((t) => <Cell key={t} tick={state.ticks[t]} slot={slot} pending={t === current && state.phase !== 'decode'} />)}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-1.5 text-[10px] text-slate-400"><span className="rounded bg-rose-950 px-1 font-mono text-rose-300">×</span> slot left empty while a request waits</p>
    </div>
  );
}

function Queue({ state, scenario }: { state: ServingSnapshot; scenario: ServingScenario }) {
  const waiting = scenario.requests.filter((r) => state.ticks.at(-1)?.waiting.includes(r.id));
  return (
    <div data-testid="serving-queue" className={`space-y-2 p-3 ${PANEL}`}>
      <div className="font-semibold text-slate-200">Waiting queue</div>
      <div className="flex flex-wrap gap-1.5 font-mono text-[11px]">
        {waiting.length === 0 ? <span className="text-slate-500">empty</span> : waiting.map((r) => <span key={r.id} className={`rounded px-2 py-0.5 text-white ${REQUEST_COLOR[r.id]}`}>{r.id}: {r.tokens} tokens</span>)}
      </div>
    </div>
  );
}

function Totals({ runs, mode }: { runs: Readonly<Record<BatchingMode, ServingRun>>; mode: BatchingMode }) {
  const rows: readonly [string, (t: ServingRun['totals']) => string][] = [
    ['Ticks to finish', (t) => String(t.ticks)],
    ['Slots busy', (t) => `${Math.round(t.busy * 100)}%`],
    ['Average wait', (t) => `${t.wait.toFixed(1)} ticks`],
  ];
  return (
    <div className={`p-3 ${PANEL}`}>
      <table data-testid="serving-totals" className="w-full text-right">
        <thead><tr className="text-slate-400"><td />{MODES.map((m) => <th key={m.id} className={m.id === mode ? 'text-indigo-300' : 'font-normal'}>{m.label}</th>)}</tr></thead>
        <tbody>
          {rows.map(([label, show]) => (
            <tr key={label}><th className="py-0.5 text-left font-normal text-slate-300">{label}</th>{MODES.map((m) => <td key={m.id} className={`font-mono tabular-nums ${m.id === mode ? 'font-semibold text-slate-100' : 'text-slate-400'}`}>{show(runs[m.id].totals)}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function LlmServingView() {
  const [scenario, setScenario] = useState(SERVING_SCENARIOS[0]);
  const [mode, setMode] = useState<BatchingMode>('static');
  const [slots, setSlots] = useState(3);
  const [stepIndex, setStepIndex] = useState(Infinity); // clamped below, so every run opens on its result
  const [isPlaying, setIsPlaying] = useState(false);
  const [speedMs, setSpeedMs] = useState(DEFAULT_SPEED_MS);
  const runs = useMemo(() => ({
    static: generateServingTrace(scenario.requests, 'static', slots),
    continuous: generateServingTrace(scenario.requests, 'continuous', slots),
  }), [scenario, slots]);
  const { steps } = runs[mode];
  const safeIdx = clampStepIndex(stepIndex, steps.length);
  const step = steps[safeIdx];
  const showResult = () => { setStepIndex(Infinity); setIsPlaying(false); };

  return (
    <div className="space-y-4">
      <ProblemBanner
        testId="serving-banner"
        title="LLM Serving (Static vs Continuous Batching)"
        realWorldUses="vLLM, Hugging Face TGI, TensorRT-LLM"
        goal="Keep every batch slot on the GPU busy, so more answers finish per second and fewer requests sit in the queue."
        whenToUse="Use continuous batching when answers vary in length or requests keep arriving, as in chat. For an offline job where every answer has the same length, static batching is just as fast."
        howToRead="Each row is a batch slot, and in one tick every running request writes one token. Static batching refills only after the whole batch ends, so slots sit empty. Switch to Continuous to fill them. Prompt processing and memory limits are left out."
        scenarios={SERVING_SCENARIOS}
        activeScenarioId={scenario.id}
        onSelectScenario={(id) => { setScenario(SERVING_SCENARIOS.find((s) => s.id === id) ?? SERVING_SCENARIOS[0]); showResult(); }}
      />
      <section className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/70 p-3 text-xs sm:p-4">
        <div className="flex flex-wrap items-center gap-3 text-slate-300">
          <div role="group" aria-label="Batching mode" className="flex gap-1.5">
            {MODES.map((m) => <button key={m.id} type="button" aria-pressed={mode === m.id} onClick={() => { setMode(m.id); showResult(); }} className={`rounded-md border px-3 py-1.5 font-medium transition ${mode === m.id ? 'border-indigo-400/60 bg-indigo-600 text-white' : 'border-slate-700 bg-slate-800 text-slate-300'}`}>{m.label}</button>)}
          </div>
          <label className="flex items-center gap-1.5">Slots
            <select aria-label="Slots" value={slots} onChange={(e) => { setSlots(Number(e.target.value)); showResult(); }} className="rounded-md border border-slate-700 bg-slate-800 px-2 py-1 font-mono text-slate-100">
              {[2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        </div>
        <Timeline state={step.state} columns={Math.max(runs.static.totals.ticks, runs.continuous.totals.ticks)} />
        <div className="grid gap-3 md:grid-cols-2">
          <Queue state={step.state} scenario={scenario} />
          <Totals runs={runs} mode={mode} />
        </div>
      </section>
      <PlaybackControls stepIndex={safeIdx} totalSteps={steps.length} isPlaying={isPlaying} speedMs={speedMs} narration={step.description} onStepChange={setStepIndex} onPlayingChange={setIsPlaying} onSpeedChange={setSpeedMs} />
      <CodePanel template={LLM_SERVING_CODE} activeLineId={step.state.phase} />
    </div>
  );
}
