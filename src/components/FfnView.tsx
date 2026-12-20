import { useMemo, useState } from 'react';
import { FFN_SCENARIOS, gelu, generateFfnTrace, relu, type FfnActivation, type FfnScenario, type FfnSnapshot } from '../engine/ffn';
import { activeFfnLine, FFN_CODE } from '../engine/pseudocode';
import { DEFAULT_SPEED_MS, clampStepIndex } from '../engine/trace';
import { CodePanel } from './CodePanel';
import { PlaybackControls } from './PlaybackControls';
import { ProblemBanner } from './ProblemBanner';

function ActivationCurve({ state }: { state: FfnSnapshot }) {
  const w = 180;
  const h = 112;
  const padX = 14;
  const padY = 12;
  const xMin = -2.2;
  const xMax = 2.2;
  const yMin = -0.6;
  const yMax = 2.2;
  const mapX = (x: number) => padX + ((x - xMin) / (xMax - xMin)) * (w - padX * 2);
  const mapY = (y: number) => h - padY - ((y - yMin) / (yMax - yMin)) * (h - padY * 2);

  const buildPath = (fn: (z: number) => number) => {
    const pts: string[] = [];
    for (let i = 0; i <= 44; i += 1) {
      const z = xMin + (i / 44) * (xMax - xMin);
      const y = Math.min(yMax, Math.max(yMin, fn(z)));
      pts.push(`${i === 0 ? 'M' : 'L'}${mapX(z).toFixed(1)},${mapY(y).toFixed(1)}`);
    }
    return pts.join(' ');
  };

  const activeFn = state.activation === 'relu' ? relu : gelu;
  const otherFn = state.activation === 'relu' ? gelu : relu;
  const activeDotIdx = state.phase === 'activate' ? state.activeNeuron : null;
  const dotZ = activeDotIdx !== null ? state.hiddenPre[activeDotIdx] : null;
  const dotY = dotZ !== null ? activeFn(dotZ) : null;
  const clampedZ = dotZ !== null ? Math.min(xMax, Math.max(xMin, dotZ)) : 0;
  const clampedY = dotY !== null ? Math.min(yMax, Math.max(yMin, dotY)) : 0;

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5 flex flex-col justify-between space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="font-semibold text-indigo-300">{state.activation === 'relu' ? 'ReLU' : 'GELU'} Curve</span>
        <span className="font-mono text-[9px] text-slate-500">dashed = {state.activation === 'relu' ? 'GELU' : 'ReLU'}</span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-28" role="img" aria-label={`${state.activation.toUpperCase()} activation curve`}>
        <line x1={padX} y1={mapY(0)} x2={w - padX} y2={mapY(0)} stroke="rgba(100,116,139,0.45)" strokeWidth="1" />
        <line x1={mapX(0)} y1={padY} x2={mapX(0)} y2={h - padY} stroke="rgba(100,116,139,0.45)" strokeWidth="1" />
        <path d={buildPath(otherFn)} fill="none" stroke="rgba(148,163,184,0.35)" strokeWidth="1.25" strokeDasharray="3 3" />
        <path d={buildPath(activeFn)} fill="none" stroke="#818cf8" strokeWidth="2" />
        {dotZ !== null && dotY !== null && (
          <g>
            <line x1={mapX(clampedZ)} y1={mapY(0)} x2={mapX(clampedZ)} y2={mapY(clampedY)} stroke="rgba(251,191,36,0.55)" strokeDasharray="2 2" />
            <circle cx={mapX(clampedZ)} cy={mapY(clampedY)} r="4" fill="#fbbf24" stroke="#0f172a" strokeWidth="1.2" />
          </g>
        )}
      </svg>
      <div className="font-mono text-[10px] text-center text-slate-400 tabular-nums h-4">
        {dotZ !== null && dotY !== null ? `h${activeDotIdx}: ${dotZ.toFixed(2)} → ${dotY.toFixed(2)}` : 'step to activate neurons'}
      </div>
    </div>
  );
}

function InputVec({ values, highlight }: { values: readonly number[]; highlight: boolean }) {
  return (
    <div className={`rounded-xl border p-2.5 space-y-2 transition-all duration-300 ${highlight ? 'border-amber-400/70 bg-amber-950/20' : 'border-slate-800 bg-slate-950/70'}`}>
      <div className="text-[11px] font-semibold text-indigo-300">Input x (d={values.length})</div>
      <div className="space-y-1.5 font-mono text-xs">
        {values.map((v, i) => (
          <div key={i} className={`flex items-center justify-between rounded border px-2 py-1.5 tabular-nums ${highlight ? 'border-amber-400/50 bg-slate-900/90 text-amber-100' : 'border-slate-700 bg-slate-900 text-slate-100'}`}>
            <span className="text-[10px] text-slate-400">x[{i}]</span>
            <span>{v.toFixed(2)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function W1Matrix({ scenario, state }: { scenario: FfnScenario; state: FfnSnapshot }) {
  const activeRow = state.phase === 'expand' ? state.activeNeuron : null;
  return (
    <div className="min-w-0 rounded-xl border border-slate-800 bg-slate-950/70 p-2.5 space-y-1.5">
      <div className="flex items-center justify-between text-[11px]">
        <span className="font-semibold text-sky-300">W1, b1 · Expand (d → 4d)</span>
        <span className="font-mono text-[10px] text-slate-500">8 × 2</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[200px] table-fixed border-separate border-spacing-0.5 text-center font-mono text-[10px]">
          <thead>
            <tr>
              <th className="w-10 px-1 py-0.5 text-left text-slate-500">row</th>
              <th className="rounded bg-slate-800/80 py-0.5 text-slate-400">x0</th>
              <th className="rounded bg-slate-800/80 py-0.5 text-slate-400">x1</th>
              <th className="rounded bg-slate-800/60 py-0.5 text-indigo-300">b1</th>
            </tr>
          </thead>
          <tbody>
            {scenario.w1.map((row, r) => {
              const isAct = activeRow === r;
              return (
                <tr key={r}>
                  <th className={`rounded px-1 py-0.5 text-left ${isAct ? 'bg-amber-500/25 text-amber-100 ring-1 ring-amber-400/60' : 'bg-slate-800/50 text-slate-400'}`}>h{r}</th>
                  {row.map((w, c) => (
                    <td key={c} className={`h-5 rounded tabular-nums ${isAct ? 'bg-amber-500/15 text-amber-50 ring-1 ring-amber-400/45' : 'bg-slate-900/70 text-slate-300'}`}>
                      {w.toFixed(2)}
                    </td>
                  ))}
                  <td className={`h-5 rounded tabular-nums ${isAct ? 'bg-indigo-500/25 text-indigo-100 ring-1 ring-amber-400/45' : 'bg-slate-900/50 text-indigo-300/80'}`}>
                    {scenario.b1[r].toFixed(2)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function HiddenNeurons({ state }: { state: FfnSnapshot }) {
  const showAnyAct = state.phase === 'activate' || state.phase === 'project';
  const maxAbs = Math.max(1, ...state.hiddenPre.map((v) => Math.abs(v)), ...state.hiddenAct.map((v) => Math.abs(v)));
  const label = state.activation === 'relu'
    ? `${state.suppressedCount}/${state.hiddenPre.length} zeroed`
    : `${state.suppressedCount}/${state.hiddenPre.length} dampened`;

  return (
    <div data-testid="ffn-neurons" className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-sky-300">
          Hidden Layer (4d = {state.hiddenPre.length} neurons) · <span className="font-mono font-normal text-slate-400">z (pre) → a (post)</span>
        </span>
        <span data-testid="ffn-suppressed" className="rounded border border-amber-500/30 bg-amber-950/50 px-2 py-0.5 font-mono text-[11px] text-amber-200">
          {showAnyAct ? label : 'pre-activation'}
        </span>
      </div>
      <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
        {state.hiddenPre.map((pre, i) => {
          const isExpanded = state.phase !== 'input' && (state.phase !== 'expand' || state.activeNeuron === null || i <= state.activeNeuron);
          const isActivated = state.phase === 'project' || (state.phase === 'activate' && state.activeNeuron !== null && i <= state.activeNeuron);
          const post = state.hiddenAct[i];
          const prePct = isExpanded ? Math.max(8, Math.round((Math.abs(pre) / maxAbs) * 100)) : 4;
          const postPct = isActivated ? Math.max(6, Math.round((Math.abs(post) / maxAbs) * 100)) : 4;
          const isAct = state.activeNeuron === i;
          const postBarCls = !isActivated ? 'bg-slate-800/80' : post === 0 ? 'bg-slate-600' : post < 0 ? 'bg-rose-400/85' : 'bg-emerald-400';

          return (
            <div key={i} className={`flex flex-col items-center gap-1 rounded-lg border p-2 font-mono text-[10px] transition-all duration-300 ${isAct ? 'border-amber-400 bg-amber-950/30 ring-1 ring-amber-400/50' : 'border-slate-800 bg-slate-900/70'}`}>
              <div className="flex h-14 w-full items-end justify-center gap-1">
                <div style={{ height: `${prePct}%` }} className={`w-2.5 rounded-t transition-all duration-300 ${isExpanded ? (pre < 0 ? 'bg-sky-400/55' : 'bg-sky-400/85') : 'bg-slate-800/80'}`} title="pre-activation z" />
                <div style={{ height: `${postPct}%` }} className={`w-2.5 rounded-t transition-all duration-300 ${postBarCls}`} title="post-activation a" />
              </div>
              <div className="w-full space-y-0.5 text-center tabular-nums leading-tight">
                <div className={`text-[9px] ${isExpanded ? 'text-sky-300/90' : 'text-slate-600'}`}>{isExpanded ? pre.toFixed(2) : '—'}</div>
                <div className={`font-semibold ${!isActivated ? 'text-slate-600' : post === 0 ? 'text-slate-400' : post < 0 ? 'text-rose-300' : 'text-emerald-300'}`}>
                  {isActivated ? post.toFixed(2) : '—'}
                </div>
              </div>
              <span className="text-[9px] text-slate-500">h{i}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function W2Matrix({ scenario, state }: { scenario: FfnScenario; state: FfnSnapshot }) {
  const activeRow = state.phase === 'project' ? state.activeOutput : null;
  return (
    <div className="min-w-0 rounded-xl border border-slate-800 bg-slate-950/70 p-2.5 space-y-1.5">
      <div className="flex items-center justify-between text-[11px]">
        <span className="font-semibold text-emerald-300">W2, b2 · Project (4d → d)</span>
        <span className="font-mono text-[10px] text-slate-500">2 × 8</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[390px] table-fixed border-separate border-spacing-0.5 text-center font-mono text-[10px]">
          <thead>
            <tr>
              <th className="w-9 px-1 py-0.5 text-left text-slate-500">row</th>
              {Array.from({ length: scenario.w1.length }, (_, h) => (
                <th key={h} className="rounded bg-slate-800/80 py-0.5 text-slate-400">h{h}</th>
              ))}
              <th className="w-10 rounded bg-slate-800/60 py-0.5 text-indigo-300">b2</th>
            </tr>
          </thead>
          <tbody>
            {scenario.w2.map((row, r) => {
              const isAct = activeRow === r;
              return (
                <tr key={r}>
                  <th className={`rounded px-1 py-0.5 text-left ${isAct ? 'bg-amber-500/25 text-amber-100 ring-1 ring-amber-400/60' : 'bg-slate-800/50 text-slate-400'}`}>y{r}</th>
                  {row.map((w, c) => (
                    <td key={c} className={`h-6 rounded tabular-nums ${isAct ? 'bg-amber-500/15 text-amber-50 ring-1 ring-amber-400/45' : 'bg-slate-900/70 text-slate-300'}`}>
                      {w.toFixed(1)}
                    </td>
                  ))}
                  <td className={`h-6 rounded tabular-nums ${isAct ? 'bg-indigo-500/25 text-indigo-100 ring-1 ring-amber-400/45' : 'bg-slate-900/50 text-indigo-300/80'}`}>
                    {scenario.b2[r].toFixed(2)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function OutputVec({ state }: { state: FfnSnapshot }) {
  return (
    <div className={`rounded-xl border p-2.5 space-y-2 transition-all duration-300 ${state.phase === 'project' ? 'border-amber-400/60 bg-amber-950/15' : 'border-slate-800 bg-slate-950/70'}`}>
      <div className="text-[11px] font-semibold text-emerald-300">Output y (d={state.output.length})</div>
      <div className="space-y-1.5 font-mono text-xs">
        {state.output.map((v, i) => {
          const visible = state.phase === 'project' && (state.activeOutput === null || i <= state.activeOutput);
          const isAct = state.phase === 'project' && state.activeOutput === i;
          return (
            <div key={i} className={`flex items-center justify-between rounded border px-2 py-1.5 tabular-nums transition-all duration-300 ${
              isAct
                ? 'border-amber-400 bg-amber-500/20 text-amber-100 ring-1 ring-amber-400/60 font-semibold'
                : visible
                  ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-100'
                  : 'border-slate-800 bg-slate-900/50 text-slate-600'
            }`}>
              <span className="text-[10px] opacity-80">y[{i}]</span>
              <span>{visible ? v.toFixed(2) : '—'}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function FfnView() {
  const [scenarioId, setScenarioId] = useState(FFN_SCENARIOS[0].id);
  const [activation, setActivation] = useState<FfnActivation>('gelu');
  const [isPlaying, setIsPlaying] = useState(false);
  const [speedMs, setSpeedMs] = useState(DEFAULT_SPEED_MS);
  const scenario = FFN_SCENARIOS.find((s) => s.id === scenarioId) ?? FFN_SCENARIOS[0];
  const trace = useMemo(() => generateFfnTrace(scenario, activation), [scenario, activation]);
  const [stepIndex, setStepIndex] = useState(trace.steps.length - 1);
  const safeIdx = clampStepIndex(stepIndex, trace.steps.length);
  const step = trace.steps[safeIdx];
  const st = step.state;

  return (
    <div className="space-y-4">
      <ProblemBanner
        testId="ffn-banner"
        title="Feed-Forward Network / MLP (d → 4d → d)"
        realWorldUses="Every Transformer block in GPT, Llama (SwiGLU), BERT, ViT"
        goal="Transform each token independently through a wide hidden layer (4× width), apply a non-linear activation (ReLU/GELU), and project back to model dimension d."
        whenToUse="Use right after Self-Attention in a Transformer block: Attention mixes information across tokens, while the FFN adds non-linear feature transformation and factual recall inside each token."
        howToRead="Top row shows Input x multiplied by W1 + b1 and the active GELU/ReLU curve. Middle row compares pre-activation (z, sky) vs post-activation (a, emerald/rose/gray). Bottom row projects back via W2 + b2 into Output y."
        scenarios={FFN_SCENARIOS}
        activeScenarioId={scenarioId}
        onSelectScenario={(id) => {
          const nextSc = FFN_SCENARIOS.find((s) => s.id === id) ?? FFN_SCENARIOS[0];
          setScenarioId(nextSc.id); setIsPlaying(false); setStepIndex(generateFfnTrace(nextSc, activation).steps.length - 1);
        }}
      />
      <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 space-y-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="inline-flex rounded-lg border border-slate-700 bg-slate-950 p-0.5">
            {([['gelu', 'GELU'], ['relu', 'ReLU']] as const).map(([act, label]) => (
              <button key={act} type="button" onClick={() => setActivation(act)} className={`rounded-md px-3 py-1 font-medium transition ${activation === act ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:text-white'}`}>{label}</button>
            ))}
          </div>
          <span className="rounded-md bg-slate-800 px-2.5 py-1 font-mono text-indigo-300">d={scenario.x.length} → 4d={scenario.w1.length} → d={scenario.w2.length}</span>
        </div>
        <div className="grid gap-2.5 md:grid-cols-[128px_1fr_196px]">
          <InputVec values={st.input} highlight={st.phase === 'expand'} />
          <W1Matrix scenario={scenario} state={st} />
          <ActivationCurve state={st} />
        </div>
        <HiddenNeurons state={st} />
        <div className="grid gap-2.5 md:grid-cols-[1fr_144px]">
          <W2Matrix scenario={scenario} state={st} />
          <OutputVec state={st} />
        </div>
      </section>
      <PlaybackControls stepIndex={safeIdx} totalSteps={trace.steps.length} isPlaying={isPlaying} speedMs={speedMs} narration={step.description} onStepChange={setStepIndex} onPlayingChange={setIsPlaying} onSpeedChange={setSpeedMs} />
      <CodePanel template={FFN_CODE} activeLineId={activeFfnLine(st)} />
    </div>
  );
}
