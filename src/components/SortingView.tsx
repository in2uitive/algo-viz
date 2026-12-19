import { type FormEvent, useMemo, useState } from 'react';
import {
  generateMergeSortTrace,
  generatePresetArray,
  generateQuickSortTrace,
  parseSortingInput,
  type SortingAlgorithm,
  type SortingPreset,
  type SortingSnapshot,
} from '../engine/sorting';
import { activeSortingLine, SORTING_CODE } from '../engine/pseudocode';
import { DEFAULT_SPEED_MS } from '../engine/trace';
import { CodePanel } from './CodePanel';
import { PlaybackControls } from './PlaybackControls';
import { ProblemBanner, type BannerScenario } from './ProblemBanner';

const ALGORITHMS: readonly { id: SortingAlgorithm; label: string }[] = [
  { id: 'quicksort', label: 'QuickSort' },
  { id: 'mergesort', label: 'MergeSort' },
];
const PRESETS: readonly { id: SortingPreset; label: string }[] = [
  { id: 'random', label: 'Random' }, { id: 'nearly-sorted', label: 'Nearly Sorted' }, { id: 'reversed', label: 'Reversed' },
];
const LEGEND = [['bg-amber-400', 'Pivot'], ['bg-sky-400', 'Compare'], ['bg-rose-500', 'Swap/Write'], ['bg-emerald-500', 'Sorted']] as const;
const POINTER_STYLES: Readonly<Record<string, string>> = {
  i: 'bg-violet-500/20 text-violet-300 border-violet-400/50',
  j: 'bg-sky-500/20 text-sky-300 border-sky-400/50',
  P: 'bg-amber-500/20 text-amber-300 border-amber-400/50',
  L: 'bg-sky-500/20 text-sky-300 border-sky-400/50',
  R: 'bg-violet-500/20 text-violet-300 border-violet-400/50',
  W: 'bg-rose-500/20 text-rose-300 border-rose-400/50',
};
const POINTER_LEGEND: Readonly<Record<SortingAlgorithm, readonly [string, string][]>> = {
  quicksort: [['text-violet-300', 'i=boundary'], ['text-sky-300', 'j=scan'], ['text-amber-300', 'P=pivot']],
  mergesort: [['text-sky-300', 'L=left'], ['text-violet-300', 'R=right'], ['text-rose-300', 'W=write']],
};

function barColor(index: number, state: SortingSnapshot): string {
  if (state.swapIndices.includes(index)) return 'bg-rose-500';
  if (state.pivotIndex === index) return 'bg-amber-400';
  if (state.activeIndices.includes(index)) return 'bg-sky-400';
  if (state.sortedIndices.includes(index)) return 'bg-emerald-500';
  return 'bg-indigo-500/80';
}

function indexColor(index: number, state: SortingSnapshot): string {
  if (state.swapIndices.includes(index)) return 'text-rose-400 font-semibold';
  if (state.pivotIndex === index) return 'text-amber-400 font-semibold';
  if (state.activeIndices.includes(index)) return 'text-sky-400 font-semibold';
  return 'text-slate-500';
}

const isInRange = (idx: number, range: readonly [number, number] | null): boolean =>
  range === null || (idx >= range[0] && idx <= range[1]);

function ChartLegend({ algorithm, activeRange }: { algorithm: SortingAlgorithm; activeRange: readonly [number, number] | null }) {
  const rangeLabel = algorithm === 'quicksort' ? 'Partition' : 'Range';
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
      <div className="flex flex-wrap gap-x-3 gap-y-1.5 sm:gap-4">
        {LEGEND.map(([color, label]) => (
          <span key={label} className="flex items-center gap-1.5"><span className={`h-2.5 w-2.5 rounded-sm ${color}`} />{label}</span>
        ))}
        <span className="text-slate-500">|</span>
        {POINTER_LEGEND[algorithm].map(([color, text]) => (
          <span key={text} className={`font-mono ${color}`}>{text}</span>
        ))}
      </div>
      {activeRange && (
        <span data-testid="active-range" className="rounded-md border border-indigo-500/40 bg-indigo-950/60 px-2 py-0.5 font-mono text-[11px] text-indigo-200">
          {rangeLabel} [{activeRange[0]}..{activeRange[1]}]
        </span>
      )}
    </div>
  );
}

function PointerRow({ count, pointers }: { count: number; pointers: Readonly<Record<string, number>> }) {
  return (
    <div className="mt-1 flex min-h-5 gap-0.5 sm:gap-1.5">
      {Array.from({ length: count }, (_, idx) => {
        const tags = Object.entries(pointers).filter(([, pos]) => pos === idx).map(([name]) => name);
        return (
          <div key={idx} data-testid={`bar-pointers-${idx}`} className="flex flex-1 flex-wrap items-center justify-center gap-0.5">
            {tags.map((tag) => (
              <span key={tag} className={`rounded border px-1 text-[9px] font-mono font-semibold leading-tight ${POINTER_STYLES[tag] ?? 'border-slate-600 text-slate-300'}`}>{tag}</span>
            ))}
          </div>
        );
      })}
    </div>
  );
}

function BarChart({ state, algorithm }: { state: SortingSnapshot; algorithm: SortingAlgorithm }) {
  const maxAbs = Math.max(1, ...state.values.map((v) => Math.abs(v)));
  const count = Math.max(1, state.values.length);
  const bubbleLeft = state.callout ? Math.min(82, Math.max(18, ((state.callout.index + 0.5) / count) * 100)) : 50;
  const bubbleTone = state.swapIndices.length > 0 ? 'border-rose-400/60 bg-rose-950/90 text-rose-100' : state.activeIndices.length > 0 ? 'border-sky-400/60 bg-sky-950/90 text-sky-100' : 'border-amber-400/60 bg-amber-950/90 text-amber-100';
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 sm:p-4">
      <ChartLegend algorithm={algorithm} activeRange={state.activeRange} />
      <div className="relative overflow-x-auto rounded-lg bg-slate-950/70 px-2 pt-14 pb-2.5 sm:px-4 sm:pb-3">
        {state.callout && (
          <div data-testid="operation-bubble" style={{ left: `${bubbleLeft}%` }} className={`pointer-events-none absolute top-2 max-w-[calc(100%-1rem)] -translate-x-1/2 truncate rounded-full border px-2.5 py-1 text-[11px] font-medium shadow-lg transition-all duration-150 sm:top-2.5 sm:max-w-none sm:whitespace-nowrap sm:px-3 sm:text-xs ${bubbleTone}`}>
            {state.callout.text}
            <span className="absolute left-1/2 -bottom-1.5 h-2.5 w-2.5 -translate-x-1/2 rotate-45 border-r border-b border-inherit bg-inherit" />
          </div>
        )}
        <div className="flex h-44 items-end gap-0.5 sm:h-56 sm:gap-1.5">
          {state.values.map((value, idx) => {
            const dim = isInRange(idx, state.activeRange) ? 'opacity-100' : state.sortedIndices.includes(idx) ? 'opacity-65' : 'opacity-30';
            return (
              <div key={idx} className={`flex h-full flex-1 flex-col items-center justify-end gap-1 min-w-0 transition-opacity duration-150 ${dim}`}>
                <span className="text-[8px] font-mono text-slate-300 truncate sm:text-[10px]">{value}</span>
                <div style={{ height: `${Math.max(8, Math.round((Math.abs(value) / maxAbs) * 100))}%` }} className={`w-full rounded-t transition-all duration-150 ${barColor(idx, state)}`} />
              </div>
            );
          })}
        </div>
        <div className="mt-1.5 flex gap-0.5 border-t border-slate-800/80 pt-1.5 sm:gap-1.5">
          {state.values.map((_, idx) => (
            <div key={idx} data-testid={`bar-index-${idx}`} className={`flex-1 rounded-b text-center text-[8px] font-mono tabular-nums sm:text-[10px] ${isInRange(idx, state.activeRange) && state.activeRange ? 'bg-indigo-500/15' : ''} ${indexColor(idx, state)}`}>{idx}</div>
          ))}
        </div>
        <PointerRow count={state.values.length} pointers={state.pointers} />
      </div>
    </div>
  );
}

const SORT_SCENARIOS: readonly (BannerScenario & { readonly values?: readonly number[] })[] = [
  { id: 'generated', label: 'Generated Preset', summary: 'Uses the selected Random / Nearly Sorted / Reversed distribution & size slider.' },
  { id: 'latency', label: 'API Latencies (ms)', summary: 'Rank 12 request response times with tail-latency spikes (p50 → p99).', values: [18, 24, 15, 95, 22, 19, 88, 31, 14, 72, 27, 45] },
  { id: 'prices', label: 'E-commerce Prices ($)', summary: 'Sort product prices including ties to observe stability vs. in-place swaps.', values: [49, 12, 85, 19, 64, 12, 33, 99, 27, 41] },
];

const SORT_BANNER_COPY: Readonly<Record<SortingAlgorithm, { title: string; realWorld: string; goal: string; whenToUse: string; howToRead: string }>> = {
  quicksort: {
    title: 'QuickSort (Lomuto Partition)',
    realWorld: 'C++ std::sort / Introsort, search ranking, in-memory telemetry',
    goal: 'Partition elements around a pivot so values ≤ pivot sit left and values > pivot sit right, then recursively sort both sides in-place.',
    whenToUse: 'Use for fast in-memory array sorting when cache locality and O(log n) extra space matter and stability is not required. Avoid on adversarial/sorted data without randomized or median-of-3 pivots.',
    howToRead: 'Amber = pivot (P), sky = active scan (j), rose = swap at boundary (i), dimmed bars = outside active [low..high] partition.',
  },
  mergesort: {
    title: 'MergeSort (Divide & Conquer)',
    realWorld: 'Python/Java Timsort, external multi-GB log sorting, distributed merges',
    goal: 'Split the array into halves recursively and merge sorted halves in order with guaranteed O(n log n) time and stable tie ordering.',
    whenToUse: 'Use when you need guaranteed O(n log n) worst-case time, stable ordering of equal keys, linked-list sorting, or external disk/stream merges. Trade-off: O(n) extra memory.',
    howToRead: 'Sky = comparing Left (L) vs. Right (R) fronts, rose = writing chosen value at W, dimmed bars = outside active [left..right] merge range.',
  },
};

export function SortingView() {
  const [algorithm, setAlgorithm] = useState<SortingAlgorithm>('quicksort');
  const [preset, setPreset] = useState<SortingPreset>('random');
  const [scenarioId, setScenarioId] = useState('generated');
  const [size, setSize] = useState(14);
  const [values, setValues] = useState<number[]>(() => generatePresetArray('random', 14));
  const [customText, setCustomText] = useState('42, 17, 8, 99, 23, 54, 12, 31');
  const [error, setError] = useState<string | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speedMs, setSpeedMs] = useState(DEFAULT_SPEED_MS);

  const trace = useMemo(() => (algorithm === 'quicksort' ? generateQuickSortTrace(values) : generateMergeSortTrace(values)), [algorithm, values]);
  const current = trace.steps[Math.min(stepIndex, trace.steps.length - 1)];
  const resetTrace = (next: number[]) => { setValues(next); setError(null); setIsPlaying(false); setStepIndex(0); };
  const switchAlgorithm = (next: SortingAlgorithm) => { setAlgorithm(next); setError(null); setIsPlaying(false); setStepIndex(0); };
  const loadPreset = (p: SortingPreset, n: number) => { setPreset(p); setSize(n); setScenarioId('generated'); resetTrace(generatePresetArray(p, n)); };
  const handleApply = (e: FormEvent) => {
    e.preventDefault();
    const parsed = parseSortingInput(customText);
    if (!parsed.ok) { setError(parsed.error); return; }
    setScenarioId('custom');
    resetTrace(parsed.values);
  };
  const selectScenario = (id: string) => {
    setScenarioId(id);
    const sc = SORT_SCENARIOS.find((s) => s.id === id);
    if (sc?.values) {
      setCustomText(sc.values.join(', '));
      setSize(sc.values.length);
      resetTrace([...sc.values]);
    } else {
      resetTrace(generatePresetArray(preset, size));
    }
  };
  const copy = SORT_BANNER_COPY[algorithm];

  return (
    <div className="space-y-4">
      <ProblemBanner
        testId="sorting-guide"
        title={copy.title}
        realWorldUses={copy.realWorld}
        goal={copy.goal}
        whenToUse={copy.whenToUse}
        howToRead={copy.howToRead}
        scenarios={SORT_SCENARIOS}
        activeScenarioId={scenarioId}
        onSelectScenario={selectScenario}
      />
      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3 space-y-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-700 bg-slate-950 p-0.5">
              {ALGORITHMS.map((item) => (
                <button key={item.id} type="button" onClick={() => switchAlgorithm(item.id)} className={`rounded-md px-3 py-1 text-xs font-medium transition ${algorithm === item.id ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:text-white'}`}>{item.label}</button>
              ))}
            </div>
            {PRESETS.map((item) => (
              <button key={item.id} type="button" onClick={() => loadPreset(item.id, size)} className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${preset === item.id ? 'bg-indigo-600 text-white' : 'border border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>{item.label}</button>
            ))}
            <label className="flex items-center gap-2 text-xs text-slate-300 sm:ml-2">
              <span>Size ({size})</span>
              <input type="range" aria-label="Array size" min={5} max={30} value={size} onChange={(e) => loadPreset(preset, Number(e.target.value))} className="w-24 accent-indigo-500" />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
            <span data-testid="algo-complexity" className="rounded-md bg-slate-800 px-2.5 py-1 text-indigo-300">{trace.algorithm}: {trace.complexity.time}</span>
            <span className="rounded-md bg-slate-800 px-2.5 py-1 text-slate-300">Cmp: {current.state.comparisons}</span>
            <span className="rounded-md bg-slate-800 px-2.5 py-1 text-slate-300">{algorithm === 'quicksort' ? 'Swaps' : 'Writes'}: {current.state.swaps}</span>
          </div>
        </div>
        <form onSubmit={handleApply} className="flex items-center gap-2">
          <input type="text" aria-label="Custom values" value={customText} onChange={(e) => setCustomText(e.target.value)} placeholder="42, 17, 8, 99" className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100 font-mono" />
          <button type="submit" className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700">Apply</button>
        </form>
        {error && <p role="alert" className="text-xs text-rose-400">{error}</p>}
      </div>
      <BarChart state={current.state} algorithm={algorithm} />
      <CodePanel key={algorithm} template={SORTING_CODE[algorithm]} activeLineId={activeSortingLine(algorithm, current.state, current.description)} />
      <PlaybackControls stepIndex={stepIndex} totalSteps={trace.steps.length} isPlaying={isPlaying} speedMs={speedMs} narration={current.description} onStepChange={setStepIndex} onPlayingChange={setIsPlaying} onSpeedChange={setSpeedMs} />
    </div>
  );
}
