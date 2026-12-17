import { type FormEvent, useMemo, useState } from 'react';
import { generatePresetArray, generateQuickSortTrace, parseSortingInput, type SortingPreset, type SortingSnapshot } from '../engine/sorting';
import { DEFAULT_SPEED_MS } from '../engine/trace';
import { PlaybackControls } from './PlaybackControls';

const PRESETS: readonly { id: SortingPreset; label: string }[] = [
  { id: 'random', label: 'Random' }, { id: 'nearly-sorted', label: 'Nearly Sorted' }, { id: 'reversed', label: 'Reversed' },
];
const LEGEND = [['bg-amber-400', 'Pivot'], ['bg-sky-400', 'Compare'], ['bg-rose-500', 'Swap'], ['bg-emerald-500', 'Sorted']] as const;

function barColor(index: number, state: SortingSnapshot): string {
  if (state.swapIndices.includes(index)) return 'bg-rose-500';
  if (state.pivotIndex === index) return 'bg-amber-400';
  if (state.activeIndices.includes(index)) return 'bg-sky-400';
  if (state.sortedIndices.includes(index)) return 'bg-emerald-500';
  return 'bg-indigo-500/80';
}

const POINTER_STYLES: Readonly<Record<string, string>> = {
  i: 'bg-violet-500/20 text-violet-300 border-violet-400/50',
  j: 'bg-sky-500/20 text-sky-300 border-sky-400/50',
  P: 'bg-amber-500/20 text-amber-300 border-amber-400/50',
};

function indexColor(index: number, state: SortingSnapshot): string {
  if (state.swapIndices.includes(index)) return 'text-rose-400 font-semibold';
  if (state.pivotIndex === index) return 'text-amber-400 font-semibold';
  if (state.activeIndices.includes(index)) return 'text-sky-400 font-semibold';
  return 'text-slate-500';
}

function isInActiveRange(index: number, range: readonly [number, number] | null): boolean {
  return range === null || (index >= range[0] && index <= range[1]);
}

function pointersAt(index: number, pointers: Readonly<Record<string, number>>): string[] {
  return Object.entries(pointers)
    .filter(([, pos]) => pos === index)
    .map(([name]) => name);
}

function BarChart({ state }: { state: SortingSnapshot }) {
  const maxAbs = Math.max(1, ...state.values.map((v) => Math.abs(v)));
  const count = Math.max(1, state.values.length);
  const bubbleLeft = state.callout ? Math.min(82, Math.max(18, ((state.callout.index + 0.5) / count) * 100)) : 50;
  const bubbleTone = state.swapIndices.length > 0 ? 'border-rose-400/60 bg-rose-950/90 text-rose-100' : state.activeIndices.length > 0 ? 'border-sky-400/60 bg-sky-950/90 text-sky-100' : 'border-amber-400/60 bg-amber-950/90 text-amber-100';
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
        <div className="flex flex-wrap gap-4">
          {LEGEND.map(([color, label]) => (
            <span key={label} className="flex items-center gap-1.5"><span className={`h-2.5 w-2.5 rounded-sm ${color}`} />{label}</span>
          ))}
          <span className="text-slate-500">|</span>
          <span className="font-mono text-violet-300">i=boundary</span>
          <span className="font-mono text-sky-300">j=scan</span>
          <span className="font-mono text-amber-300">P=pivot</span>
        </div>
        {state.activeRange && (
          <span data-testid="active-range" className="rounded-md border border-indigo-500/40 bg-indigo-950/60 px-2 py-0.5 font-mono text-[11px] text-indigo-200">
            Partition [{state.activeRange[0]}..{state.activeRange[1]}]
          </span>
        )}
      </div>
      <div className="relative rounded-lg bg-slate-950/70 px-4 pt-14 pb-3">
        {state.callout && (
          <div data-testid="operation-bubble" style={{ left: `${bubbleLeft}%` }} className={`pointer-events-none absolute top-2.5 -translate-x-1/2 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium shadow-lg transition-all duration-150 ${bubbleTone}`}>
            {state.callout.text}
            <span className="absolute left-1/2 -bottom-1.5 h-2.5 w-2.5 -translate-x-1/2 rotate-45 border-r border-b border-inherit bg-inherit" />
          </div>
        )}
        <div className="flex h-56 items-end gap-1.5">
          {state.values.map((value, idx) => {
            const inRange = isInActiveRange(idx, state.activeRange);
            const dimClass = inRange ? 'opacity-100' : state.sortedIndices.includes(idx) ? 'opacity-65' : 'opacity-30';
            return (
              <div key={idx} className={`flex h-full flex-1 flex-col items-center justify-end gap-1 min-w-0 transition-opacity duration-150 ${dimClass}`}>
                <span className="text-[10px] font-mono text-slate-300 truncate">{value}</span>
                <div style={{ height: `${Math.max(8, Math.round((Math.abs(value) / maxAbs) * 100))}%` }} className={`w-full rounded-t transition-all duration-150 ${barColor(idx, state)}`} />
              </div>
            );
          })}
        </div>
        <div className="mt-1.5 flex gap-1.5 border-t border-slate-800/80 pt-1.5">
          {state.values.map((_, idx) => {
            const inRange = isInActiveRange(idx, state.activeRange);
            return (
              <div key={idx} data-testid={`bar-index-${idx}`} className={`flex-1 rounded-b text-center text-[10px] font-mono tabular-nums ${inRange && state.activeRange ? 'bg-indigo-500/15' : ''} ${indexColor(idx, state)}`}>
                {idx}
              </div>
            );
          })}
        </div>
        <div className="mt-1 flex min-h-5 gap-1.5">
          {state.values.map((_, idx) => {
            const tags = pointersAt(idx, state.pointers);
            return (
              <div key={idx} data-testid={`bar-pointers-${idx}`} className="flex flex-1 flex-wrap items-center justify-center gap-0.5">
                {tags.map((tag) => (
                  <span key={tag} className={`rounded border px-1 text-[9px] font-mono font-semibold leading-tight ${POINTER_STYLES[tag] ?? 'border-slate-600 text-slate-300'}`}>
                    {tag}
                  </span>
                ))}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function SortingView() {
  const [preset, setPreset] = useState<SortingPreset>('random');
  const [size, setSize] = useState(14);
  const [values, setValues] = useState<number[]>(() => generatePresetArray('random', 14));
  const [customText, setCustomText] = useState('42, 17, 8, 99, 23, 54, 12, 31');
  const [error, setError] = useState<string | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speedMs, setSpeedMs] = useState(DEFAULT_SPEED_MS);

  const trace = useMemo(() => generateQuickSortTrace(values), [values]);
  const current = trace.steps[Math.min(stepIndex, trace.steps.length - 1)];
  const resetTrace = (next: number[]) => { setValues(next); setError(null); setIsPlaying(false); setStepIndex(0); };
  const loadPreset = (p: SortingPreset, n: number) => { setPreset(p); setSize(n); resetTrace(generatePresetArray(p, n)); };
  const handleApply = (e: FormEvent) => {
    e.preventDefault();
    const parsed = parseSortingInput(customText);
    if (!parsed.ok) { setError(parsed.error); return; }
    resetTrace(parsed.values);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {PRESETS.map((item) => (
              <button key={item.id} type="button" onClick={() => loadPreset(item.id, size)} className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${preset === item.id ? 'bg-indigo-600 text-white' : 'border border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>
                {item.label}
              </button>
            ))}
            <label className="ml-2 flex items-center gap-2 text-xs text-slate-300">
              <span>Size ({size})</span>
              <input type="range" aria-label="Array size" min={5} max={30} value={size} onChange={(e) => loadPreset(preset, Number(e.target.value))} className="w-24 accent-indigo-500" />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
            <span className="rounded-md bg-slate-800 px-2.5 py-1 text-indigo-300">{trace.algorithm}: {trace.complexity.time}</span>
            <span className="rounded-md bg-slate-800 px-2.5 py-1 text-slate-300">Cmp: {current.state.comparisons}</span>
            <span className="rounded-md bg-slate-800 px-2.5 py-1 text-slate-300">Swaps: {current.state.swaps}</span>
          </div>
        </div>
        <form onSubmit={handleApply} className="flex flex-wrap items-center gap-2">
          <input type="text" aria-label="Custom values" value={customText} onChange={(e) => setCustomText(e.target.value)} placeholder="42, 17, 8, 99" className="flex-1 min-w-52 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100 font-mono" />
          <button type="submit" className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700">Apply</button>
        </form>
        {error && <p role="alert" className="text-xs text-rose-400">{error}</p>}
      </div>
      <BarChart state={current.state} />
      <PlaybackControls stepIndex={stepIndex} totalSteps={trace.steps.length} isPlaying={isPlaying} speedMs={speedMs} narration={current.description} onStepChange={setStepIndex} onPlayingChange={setIsPlaying} onSpeedChange={setSpeedMs} />
    </div>
  );
}
