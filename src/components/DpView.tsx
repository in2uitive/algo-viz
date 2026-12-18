import { type FormEvent, useMemo, useState } from 'react';
import {
  generateKnapsackTrace,
  generateLcsTrace,
  KNAPSACK_SCENARIOS,
  LCS_SCENARIOS,
  validateKnapsackInput,
  validateLcsInput,
  type DpCoord,
  type DpProblem,
  type DpSnapshot,
  type KnapsackScenario,
} from '../engine/dp';
import { activeDpLine, DP_CODE } from '../engine/pseudocode';
import { DEFAULT_SPEED_MS } from '../engine/trace';
import { CodePanel } from './CodePanel';
import { PlaybackControls } from './PlaybackControls';

const hasCoord = (list: readonly DpCoord[], r: number, c: number): boolean => list.some(([lr, lc]) => lr === r && lc === c);

function cellRole(snapshot: DpSnapshot, r: number, c: number): 'active' | 'dep' | 'backtrack' | 'idle' {
  if (snapshot.activeCell && snapshot.activeCell[0] === r && snapshot.activeCell[1] === c) return 'active';
  if (hasCoord(snapshot.dependsOn, r, c)) return 'dep';
  if (hasCoord(snapshot.backtrackPath, r, c)) return 'backtrack';
  return 'idle';
}

const CELL_STYLES: Readonly<Record<ReturnType<typeof cellRole>, string>> = {
  active: 'bg-indigo-600 text-white font-bold ring-2 ring-indigo-300',
  dep: 'bg-sky-500/30 text-sky-100 font-semibold ring-1 ring-sky-400',
  backtrack: 'bg-emerald-500/30 text-emerald-100 font-semibold ring-1 ring-emerald-400',
  idle: 'bg-slate-950/70 text-slate-300',
};

function DpGuide({
  problem,
  capacity,
  knapsackScenario,
  lcsScenarioId,
  strA,
  strB,
  onSelectKnapsack,
  onSelectLcs,
}: {
  problem: DpProblem;
  capacity: number;
  knapsackScenario: KnapsackScenario;
  lcsScenarioId: string;
  strA: string;
  strB: string;
  onSelectKnapsack: (s: KnapsackScenario) => void;
  onSelectLcs: (id: string, a: string, b: string) => void;
}) {
  if (problem === 'knapsack') {
    return (
      <section data-testid="dp-guide" className="rounded-xl border border-indigo-500/25 bg-indigo-950/20 px-4 py-3 text-xs leading-relaxed text-slate-300 space-y-1.5">
        <p>
          <span className="font-semibold text-indigo-300">0/1 Knapsack Problem:</span> Pick a subset of items (each usable at most once) within budget{' '}
          <span className="font-mono text-slate-100">≤ {capacity} {knapsackScenario.unit}</span> to maximize total value.{' '}
          <span className="text-slate-400">Real-world uses: cloud container bin-packing, ad budget allocation, sprint planning.</span>
        </p>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-semibold text-slate-300">Scenarios:</span>
          {KNAPSACK_SCENARIOS.map((sc) => (
            <button
              key={sc.id}
              type="button"
              onClick={() => onSelectKnapsack(sc)}
              className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                knapsackScenario.id === sc.id ? 'bg-indigo-600 text-white' : 'border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
            >
              {sc.label}
            </button>
          ))}
          <span className="text-[11px] text-slate-400">{knapsackScenario.summary}</span>
        </div>
        <p className="flex flex-wrap items-center gap-1.5">
          <span className="font-semibold text-slate-300">Items:</span>
          {knapsackScenario.items.map((it) => (
            <span key={it.name} className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[11px] text-slate-200">
              {it.name} ({it.weight} {knapsackScenario.unit}, val {it.value})
            </span>
          ))}
        </p>
        <p className="text-slate-400">
          <span className="font-semibold text-slate-300">Table guide:</span>{' '}
          <span className="font-mono text-slate-200">dp[i][w]</span> = best value with first <span className="font-mono">i</span> items in budget <span className="font-mono">w</span>.{' '}
          <span className="text-sky-300">Sky</span> = subproblems compared; <span className="text-emerald-300">emerald</span> = chosen items traced backward.
        </p>
      </section>
    );
  }
  const activeLcs = LCS_SCENARIOS.find((s) => s.id === lcsScenarioId);
  return (
    <section data-testid="dp-guide" className="rounded-xl border border-indigo-500/25 bg-indigo-950/20 px-4 py-3 text-xs leading-relaxed text-slate-300 space-y-1.5">
      <p>
        <span className="font-semibold text-indigo-300">Longest Common Subsequence (LCS):</span> Find the longest sequence appearing in both{' '}
        <span className="font-mono text-slate-100">&quot;{strA}&quot;</span> and{' '}
        <span className="font-mono text-slate-100">&quot;{strB}&quot;</span> in left-to-right order (gaps allowed).{' '}
        <span className="text-slate-400">Real-world uses: git diff, DNA sequence alignment, spell/document diffing.</span>
      </p>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="font-semibold text-slate-300">Scenarios:</span>
        {LCS_SCENARIOS.map((sc) => (
          <button
            key={sc.id}
            type="button"
            onClick={() => onSelectLcs(sc.id, sc.a, sc.b)}
            className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
              lcsScenarioId === sc.id ? 'bg-indigo-600 text-white' : 'border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
            }`}
          >
            {sc.label}
          </button>
        ))}
        {activeLcs && <span className="text-[11px] text-slate-400">{activeLcs.summary}</span>}
      </div>
      <p className="text-slate-400">
        <span className="font-semibold text-slate-300">Table guide:</span>{' '}
        <span className="font-mono text-slate-200">dp[i][j]</span> = LCS length of prefixes <span className="font-mono">A[0..i)</span> &amp; <span className="font-mono">B[0..j)</span>. Match → <span className="font-mono text-sky-300">1 + diagonal</span>; mismatch → <span className="font-mono text-sky-300">max(up, left)</span>.
      </p>
    </section>
  );
}

function DpRow({ snapshot, row, r }: { snapshot: DpSnapshot; row: readonly number[]; r: number }) {
  return (
    <tr>
      <th className="whitespace-nowrap rounded bg-slate-800/60 px-2 py-1 text-left text-slate-300">{snapshot.rowLabels[r]}</th>
      {row.map((val, c) => {
        const role = cellRole(snapshot, r, c);
        return <td key={c} data-dp-role={role} className={`rounded px-2.5 py-1.5 tabular-nums transition ${CELL_STYLES[role]}`}>{val}</td>;
      })}
    </tr>
  );
}

function DpTable({ snapshot }: { snapshot: DpSnapshot }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span data-testid="dp-recurrence" className="rounded-md border border-slate-800 bg-slate-950 px-2.5 py-1 font-mono text-sky-300">{snapshot.recurrence}</span>
        <div className="flex flex-wrap gap-3 text-slate-400">
          <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-indigo-500" />Active</span>
          <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-sky-400" />Dependency</span>
          <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />Backtrack</span>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-separate border-spacing-1 text-center font-mono text-xs">
          <thead>
            <tr>
              <th className="px-2 py-1 text-left text-slate-500">i \ j</th>
              {snapshot.colLabels.map((label, c) => <th key={c} className="rounded bg-slate-800/80 px-2 py-1 text-slate-300">{label}</th>)}
            </tr>
          </thead>
          <tbody>
            {snapshot.table.map((row, r) => <DpRow key={r} snapshot={snapshot} row={row} r={r} />)}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function DpView() {
  const [problem, setProblem] = useState<DpProblem>('knapsack');
  const [knapsackScenario, setKnapsackScenario] = useState<KnapsackScenario>(KNAPSACK_SCENARIOS[0]);
  const [capacity, setCapacity] = useState(KNAPSACK_SCENARIOS[0].capacity);
  const [capInput, setCapInput] = useState(String(KNAPSACK_SCENARIOS[0].capacity));
  const [lcsScenarioId, setLcsScenarioId] = useState(LCS_SCENARIOS[0].id);
  const [strA, setStrA] = useState(LCS_SCENARIOS[0].a);
  const [strB, setStrB] = useState(LCS_SCENARIOS[0].b);
  const [draftA, setDraftA] = useState(LCS_SCENARIOS[0].a);
  const [draftB, setDraftB] = useState(LCS_SCENARIOS[0].b);
  const [error, setError] = useState<string | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speedMs, setSpeedMs] = useState(DEFAULT_SPEED_MS);

  const trace = useMemo(
    () => (problem === 'knapsack' ? generateKnapsackTrace(knapsackScenario.items, capacity) : generateLcsTrace(strA, strB)),
    [problem, knapsackScenario, capacity, strA, strB],
  );
  const current = trace.steps[Math.min(stepIndex, trace.steps.length - 1)];
  const switchProblem = (next: DpProblem) => { setProblem(next); setError(null); setIsPlaying(false); setStepIndex(0); };

  const selectKnapsackScenario = (sc: KnapsackScenario) => {
    setKnapsackScenario(sc); setCapacity(sc.capacity); setCapInput(String(sc.capacity));
    setError(null); setIsPlaying(false); setStepIndex(0);
  };
  const selectLcsScenario = (id: string, a: string, b: string) => {
    setLcsScenarioId(id); setStrA(a); setStrB(b); setDraftA(a); setDraftB(b);
    setError(null); setIsPlaying(false); setStepIndex(0);
  };

  const handleApply = (e: FormEvent) => {
    e.preventDefault();
    if (problem === 'knapsack') {
      const parsedCap = capInput.trim() === '' ? Number.NaN : Number(capInput);
      const check = validateKnapsackInput(knapsackScenario.items, parsedCap);
      if (!check.ok) { setError(check.error); return; }
      setCapacity(parsedCap);
    } else {
      const a = draftA.trim().toUpperCase();
      const b = draftB.trim().toUpperCase();
      const check = validateLcsInput(a, b);
      if (!check.ok) { setError(check.error); return; }
      setLcsScenarioId('custom'); setStrA(a); setStrB(b);
    }
    setError(null); setIsPlaying(false); setStepIndex(0);
  };

  return (
    <div className="space-y-4">
      <DpGuide
        problem={problem}
        capacity={capacity}
        knapsackScenario={knapsackScenario}
        lcsScenarioId={lcsScenarioId}
        strA={strA}
        strB={strB}
        onSelectKnapsack={selectKnapsackScenario}
        onSelectLcs={selectLcsScenario}
      />
      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-lg border border-slate-700 bg-slate-950 p-0.5">
            {(['knapsack', 'lcs'] as const).map((id) => (
              <button key={id} type="button" onClick={() => switchProblem(id)} className={`rounded-md px-3 py-1 text-xs font-medium transition ${problem === id ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:text-white'}`}>{id === 'knapsack' ? '0/1 Knapsack' : 'LCS'}</button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
            <span className="rounded-md bg-slate-800 px-2.5 py-1 text-indigo-300">{trace.algorithm}: {trace.complexity.time}</span>
            <span data-testid="dp-solution" className="rounded-md border border-emerald-500/40 bg-emerald-950/70 px-2.5 py-1 text-emerald-200">
              Optimal: {current.state.optimalValue}{current.state.solutionSummary ? ` (${current.state.solutionSummary})` : ''}
            </span>
          </div>
        </div>
        <form onSubmit={handleApply} className="flex flex-wrap items-center gap-2">
          {problem === 'knapsack' ? (
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <span>Capacity (0–12)</span>
              <input type="number" aria-label="Knapsack capacity" value={capInput} onChange={(e) => setCapInput(e.target.value)} className="w-20 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-sm font-mono text-slate-100" />
            </label>
          ) : (
            <>
              <input type="text" aria-label="String A" value={draftA} onChange={(e) => setDraftA(e.target.value)} placeholder="String A" className="w-36 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-sm font-mono text-slate-100" />
              <input type="text" aria-label="String B" value={draftB} onChange={(e) => setDraftB(e.target.value)} placeholder="String B" className="w-36 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-sm font-mono text-slate-100" />
            </>
          )}
          <button type="submit" className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700">Apply</button>
        </form>
        {error && <p role="alert" className="text-xs text-rose-400">{error}</p>}
      </div>
      <DpTable snapshot={current.state} />
      <CodePanel key={problem} template={DP_CODE[problem]} activeLineId={activeDpLine(problem, current.state)} />
      <PlaybackControls stepIndex={stepIndex} totalSteps={trace.steps.length} isPlaying={isPlaying} speedMs={speedMs} narration={current.description} onStepChange={setStepIndex} onPlayingChange={setIsPlaying} onSpeedChange={setSpeedMs} />
    </div>
  );
}
