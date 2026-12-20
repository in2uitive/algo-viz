import { useMemo, useState } from 'react';
import { FFN_SCENARIOS, generateFfnTrace, type FfnActivation, type FfnSnapshot } from '../engine/ffn';
import { activeFfnLine, FFN_CODE } from '../engine/pseudocode';
import { DEFAULT_SPEED_MS, clampStepIndex } from '../engine/trace';
import { CodePanel } from './CodePanel';
import { PlaybackControls } from './PlaybackControls';
import { ProblemBanner } from './ProblemBanner';

function VecStrip({ title, values, tone }: { title: string; values: readonly number[]; tone: string }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-2">
      <div className={`text-xs font-semibold ${tone}`}>{title}</div>
      <div className="flex flex-wrap gap-1.5 font-mono text-xs">
        {values.map((v, i) => (
          <span key={i} className="rounded border border-slate-700 bg-slate-900 px-2 py-1 tabular-nums text-slate-100">
            [{i}] {v.toFixed(2)}
          </span>
        ))}
      </div>
    </div>
  );
}

function HiddenNeurons({ state }: { state: FfnSnapshot }) {
  const showAct = state.phase === 'activate' || state.phase === 'project';
  const vals = showAct ? state.hiddenAct : state.hiddenPre;
  const maxAbs = Math.max(1, ...vals.map((v) => Math.abs(v)));
  const label = state.activation === 'relu'
    ? `${state.suppressedCount}/${vals.length} zeroed`
    : `${state.suppressedCount}/${vals.length} dampened`;

  return (
    <div data-testid="ffn-neurons" className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-sky-300">Hidden Layer (4d = {vals.length} neurons)</span>
        <span data-testid="ffn-suppressed" className="rounded border border-amber-500/30 bg-amber-950/50 px-2 py-0.5 font-mono text-[11px] text-amber-200">
          {showAct ? label : 'pre-activation'}
        </span>
      </div>
      <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
        {vals.map((v, i) => {
          const pct = Math.max(6, Math.round((Math.abs(v) / maxAbs) * 100));
          const isZero = state.phase === 'input' || (showAct && v === 0);
          const isAct = state.activeNeuron === i;
          const barCls = isZero ? 'bg-slate-700' : v < 0 ? 'bg-rose-400/80' : 'bg-emerald-400';
          return (
            <div key={i} className={`flex flex-col items-center gap-1 rounded-lg border p-2 font-mono text-[10px] ${isAct ? 'border-amber-400 bg-amber-950/30 ring-1 ring-amber-400/50' : 'border-slate-800 bg-slate-900/70'}`}>
              <div className="flex h-16 w-full items-end justify-center">
                <div style={{ height: `${pct}%` }} className={`w-4 rounded-t transition-all ${barCls}`} />
              </div>
              <span className="tabular-nums text-slate-200">{v.toFixed(2)}</span>
              <span className="text-slate-500">h{i}</span>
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

  return (
    <div className="space-y-4">
      <ProblemBanner
        testId="ffn-banner"
        title="Feed-Forward Network / MLP (d → 4d → d)"
        realWorldUses="Every Transformer block in GPT, Llama (SwiGLU), BERT, ViT"
        goal="Transform each token independently through a wide hidden layer (4× width), apply a non-linear activation (ReLU/GELU), and project back to model dimension d."
        whenToUse="Use right after Self-Attention in a Transformer block: Attention mixes information across tokens, while the FFN adds non-linear feature transformation and factual recall inside each token."
        howToRead="Emerald bars = positive activations, rose bars = negative values, gray bars = zeroed neurons suppressed by ReLU. Toggle ReLU vs GELU to compare hard cutoff vs smooth gating."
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
        <div className="grid gap-3 md:grid-cols-2">
          <VecStrip title="Input x (d)" values={step.state.input} tone="text-indigo-300" />
          <VecStrip title="Output y (d)" values={step.state.output} tone="text-emerald-300" />
        </div>
        <HiddenNeurons state={step.state} />
      </section>
      <PlaybackControls stepIndex={safeIdx} totalSteps={trace.steps.length} isPlaying={isPlaying} speedMs={speedMs} narration={step.description} onStepChange={setStepIndex} onPlayingChange={setIsPlaying} onSpeedChange={setSpeedMs} />
      <CodePanel template={FFN_CODE} activeLineId={activeFfnLine(step.state)} />
    </div>
  );
}
