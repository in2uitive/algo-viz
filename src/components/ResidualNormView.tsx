import { useMemo, useState } from 'react';
import { activeResidualNormLine, RESIDUAL_NORM_CODE } from '../engine/pseudocode';
import { generateResidualNormTrace, RESIDUAL_SCENARIOS, type ResidualNormSnapshot } from '../engine/residualNorm';
import { DEFAULT_SPEED_MS, clampStepIndex } from '../engine/trace';
import { CodePanel } from './CodePanel';
import { PlaybackControls } from './PlaybackControls';
import { ProblemBanner } from './ProblemBanner';

function VecCard({ label, values, accent }: { label: string; values: readonly number[]; accent: string }) {
  return (
    <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5 space-y-1.5 font-mono text-xs">
      <div className={`text-[11px] font-semibold ${accent}`}>{label}</div>
      <div className="flex flex-wrap gap-1.5">
        {values.map((v, i) => <span key={i} className="rounded bg-slate-900 px-1.5 py-0.5 tabular-nums text-slate-100">{v.toFixed(2)}</span>)}
      </div>
    </div>
  );
}

function GradBars({ state }: { state: ResidualNormSnapshot }) {
  return (
    <div data-testid="grad-bars" className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-emerald-300">Gradient Norm Across {state.gradNorms.length} Layers</span>
        <span className="font-mono text-[11px] text-slate-400">d(x + f(x))/dx = 1 + df/dx</span>
      </div>
      <div className="grid grid-cols-6 gap-2">
        {state.gradNorms.map((g, i) => (
          <div key={i} className={`flex flex-col items-center gap-1 rounded-lg border p-2 font-mono text-[10px] ${state.activeLayer === i ? 'border-amber-400 bg-amber-950/30 ring-1 ring-amber-400/50' : 'border-slate-800 bg-slate-900/60'}`}>
            <div className="flex h-20 w-full items-end justify-center gap-1">
              <div style={{ height: `${Math.max(4, Math.round(g * 100))}%` }} className={`w-3 rounded-t ${state.useResidual ? 'bg-emerald-400' : 'bg-rose-400'}`} />
              {state.useResidual && (
                <div style={{ height: `${Math.max(4, Math.round(state.plainGradNorms[i] * 100))}%` }} title="Without skip" className="w-2 rounded-t bg-rose-500/45" />
              )}
            </div>
            <span className="tabular-nums text-slate-200">{g.toFixed(2)}</span>
            <span className="text-slate-500">L{i + 1}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ResidualNormView() {
  const [scenarioId, setScenarioId] = useState(RESIDUAL_SCENARIOS[0].id);
  const [useResidual, setUseResidual] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speedMs, setSpeedMs] = useState(DEFAULT_SPEED_MS);
  const scenario = RESIDUAL_SCENARIOS.find((s) => s.id === scenarioId) ?? RESIDUAL_SCENARIOS[0];
  const trace = useMemo(() => generateResidualNormTrace(scenario, useResidual), [scenario, useResidual]);
  const [stepIndex, setStepIndex] = useState(trace.steps.length - 1);
  const safeIdx = clampStepIndex(stepIndex, trace.steps.length);
  const step = trace.steps[safeIdx];

  return (
    <div className="space-y-4">
      <ProblemBanner
        testId="residual-banner"
        title="Residual Connection & LayerNorm"
        realWorldUses="ResNet, GPT-2/3/4, Llama (RMSNorm + Residual), BERT"
        goal="Stabilize activation scales with LayerNorm (μ=0, σ=1) and create a direct identity highway (x + sublayer(x)) so gradients flow cleanly across dozens of layers."
        whenToUse="Use in deep neural networks (6–100+ layers) where un-normalized activations explode/drift and gradients vanish without skip connections."
        howToRead="Emerald bars = gradient norm with Residual Skip ON; faint rose bars = plain stack without skips vanishing layer by layer. Toggle Residual Skip OFF to compare directly."
        scenarios={RESIDUAL_SCENARIOS}
        activeScenarioId={scenarioId}
        onSelectScenario={(id) => {
          const nextSc = RESIDUAL_SCENARIOS.find((s) => s.id === id) ?? RESIDUAL_SCENARIOS[0];
          setScenarioId(nextSc.id); setIsPlaying(false); setStepIndex(generateResidualNormTrace(nextSc, useResidual).steps.length - 1);
        }}
      />
      <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 space-y-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <button type="button" onClick={() => setUseResidual((v) => !v)} className={`rounded-md border px-3 py-1.5 font-medium transition ${useResidual ? 'border-emerald-400/60 bg-emerald-600 text-white' : 'border-rose-500/50 bg-rose-950/60 text-rose-200'}`}>
            Residual Skip: {useResidual ? 'ON' : 'OFF'}
          </button>
          <span data-testid="norm-stats" className="rounded-md bg-slate-800 px-2.5 py-1 font-mono text-sky-300">
            μ = {step.state.mean.toFixed(2)} · σ = {step.state.std.toFixed(2)}
          </span>
        </div>
        <div className="grid gap-2.5 sm:grid-cols-3">
          <VecCard label="Input x" values={step.state.input} accent="text-indigo-300" />
          <VecCard label="LayerNorm(x)" values={step.state.normalized} accent="text-sky-300" />
          <VecCard label={useResidual ? 'Output: x + delta' : 'Output: delta only'} values={step.state.output} accent="text-emerald-300" />
        </div>
        <GradBars state={step.state} />
      </section>
      <PlaybackControls stepIndex={safeIdx} totalSteps={trace.steps.length} isPlaying={isPlaying} speedMs={speedMs} narration={step.description} onStepChange={setStepIndex} onPlayingChange={setIsPlaying} onSpeedChange={setSpeedMs} />
      <CodePanel template={RESIDUAL_NORM_CODE} activeLineId={activeResidualNormLine(step.state)} />
    </div>
  );
}
