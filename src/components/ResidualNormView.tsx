import type { ReactNode } from 'react';
import { useMemo, useState } from 'react';
import { activeResidualNormLine, RESIDUAL_NORM_CODE } from '../engine/pseudocode';
import { generateResidualNormTrace, RESIDUAL_SCENARIOS, type ResidualNormSnapshot } from '../engine/residualNorm';
import { DEFAULT_SPEED_MS, clampStepIndex } from '../engine/trace';
import { CodePanel } from './CodePanel';
import { PlaybackControls } from './PlaybackControls';
import { ProblemBanner } from './ProblemBanner';
import type { LlmTargetTab } from './TransformerBlockView';

function VecCard({ label, values, accent, visible, active, dim, footer }: {
  label: string;
  values: readonly number[];
  accent: string;
  visible: boolean;
  active?: boolean;
  dim?: boolean;
  footer?: ReactNode;
}) {
  return (
    <div className={`min-w-0 flex flex-col justify-between rounded-lg border p-2 space-y-1 font-mono text-[10px] transition-all duration-300 ${
      active
        ? 'border-amber-400 bg-amber-950/25 ring-1 ring-amber-400/50'
        : dim
          ? 'border-slate-800/80 bg-slate-950/40 opacity-55'
          : 'border-slate-800 bg-slate-950/75'
    }`}>
      <div className="space-y-1">
        <div className={`truncate font-sans text-[11px] font-semibold ${accent}`}>{label}</div>
        <div className="space-y-0.5">
          {values.map((v, i) => (
            <div key={i} className={`flex items-center justify-between rounded px-1.5 py-0.5 tabular-nums ${
              visible ? 'bg-slate-900/90 text-slate-100' : 'bg-slate-900/40 text-slate-600'
            }`}>
              <span className="text-[9px] text-slate-500">d{i}</span>
              <span>{visible ? v.toFixed(2) : '—'}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="pt-0.5 min-h-[20px] flex items-center gap-1 text-[9px] text-slate-500">
        {footer}
      </div>
    </div>
  );
}

function FlowDiagram({ state, stepIndex, onNavigate }: { state: ResidualNormSnapshot; stepIndex: number; onNavigate?: (tab: LlmTargetTab) => void }) {
  const showNorm = stepIndex >= 3;
  const showSub = stepIndex >= 4;
  const showOut = stepIndex >= 5;
  const skipOn = state.useResidual;

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-2">
      {/* Skip connection highway bar */}
      <div className={`flex items-center gap-2 rounded-md border border-dashed px-2.5 py-1 text-[10px] font-mono transition-all duration-300 ${
        skipOn
          ? state.phase === 'add'
            ? 'border-amber-400 bg-amber-950/30 text-amber-200'
            : 'border-emerald-500/55 bg-emerald-950/25 text-emerald-300'
          : 'border-rose-500/35 bg-rose-950/15 text-rose-300/70 line-through'
      }`}>
        <span className="font-semibold">Skip Highway (x)</span>
        <span className="flex-1 border-t border-dashed border-current opacity-60" />
        <span>{skipOn ? 'adds directly to delta → y = x + delta' : 'disabled (y = delta only)'}</span>
      </div>

      {/* Main horizontal pipeline */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr] sm:items-stretch">
        <VecCard label="Input x" values={state.input} accent="text-indigo-300" visible active={state.phase === 'input'} footer={<span>raw residual stream</span>} />
        <div className="hidden self-center text-center font-mono text-xs text-slate-500 sm:block">→</div>
        <VecCard label="LayerNorm(x)" values={state.normalized} accent="text-sky-300" visible={showNorm} active={state.phase === 'norm'} footer={<span>μ=0, σ=1</span>} />
        <div className="hidden self-center text-center font-mono text-xs text-slate-500 sm:block">→</div>
        <VecCard
          label="Sublayer delta"
          values={state.sublayer}
          accent="text-violet-300"
          visible={showSub}
          active={state.phase === 'sublayer'}
          footer={
            <div className="flex flex-wrap items-center gap-1">
              <span className="text-violet-300/80">f(x_norm)</span>
              {onNavigate && (
                <>
                  <button type="button" onClick={() => onNavigate('self-attention')} className="rounded border border-violet-500/40 bg-violet-950/50 px-1 py-0.5 text-[9px] text-violet-200 hover:border-violet-400 hover:text-white transition">
                    Attn ↗
                  </button>
                  <button type="button" onClick={() => onNavigate('ffn')} className="rounded border border-violet-500/40 bg-violet-950/50 px-1 py-0.5 text-[9px] text-violet-200 hover:border-violet-400 hover:text-white transition">
                    FFN ↗
                  </button>
                </>
              )}
            </div>
          }
        />
        <div className="hidden self-center text-center font-mono text-xs text-slate-500 sm:block">{skipOn ? 'x+' : '→'}</div>
        <VecCard
          label={skipOn ? 'Output (x + delta)' : 'Output (delta)'}
          values={state.output}
          accent="text-emerald-300"
          visible={showOut}
          active={state.phase === 'add'}
          footer={<span>{skipOn ? 'next layer input' : 'skip dropped'}</span>}
        />
      </div>
    </div>
  );
}

function NormScalePanel({ state, stepIndex }: { state: ResidualNormSnapshot; stepIndex: number }) {
  const showMean = stepIndex >= 1;
  const showStd = stepIndex >= 2;
  const showNorm = stepIndex >= 3;
  const isMeanStep = stepIndex === 1;
  const isStdStep = stepIndex === 2;

  const rawMaxAbs = Math.max(1, ...state.input.map((v) => Math.abs(v)));
  const normMaxAbs = 2.0;
  const meanPct = 50 + (Math.max(-rawMaxAbs, Math.min(rawMaxAbs, state.mean)) / rawMaxAbs) * 50;
  const sumExpr = state.input.map((v) => v.toFixed(1)).join(' + ');

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-sky-300">LayerNorm Scale Shift <span className="font-mono font-normal text-slate-400">x_norm = (x − μ) / √(σ² + ε)</span></span>
        <span className="font-mono text-[10px] text-slate-400">
          {showMean ? `μ=${state.mean.toFixed(2)}` : 'μ=—'} · {showStd ? `σ=${state.std.toFixed(2)}` : 'σ=—'} → {showNorm ? 'μ=0.00 · σ=1.00' : 'pending'}
        </span>
      </div>

      {/* Live μ and σ formula cards */}
      <div className="grid gap-2 md:grid-cols-2 font-mono text-[10px]">
        <div className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 transition-all duration-300 ${
          isMeanStep
            ? 'border-amber-400 bg-amber-950/35 text-amber-100 ring-1 ring-amber-400/50'
            : showMean
              ? 'border-sky-500/35 bg-slate-900/70 text-slate-200'
              : 'border-slate-800/80 bg-slate-900/40 text-slate-600'
        }`}>
          <span className="truncate">{showMean ? `μ = (${sumExpr}) / ${state.input.length}` : 'μ = mean(x)'}</span>
          <span className={`shrink-0 font-bold tabular-nums ${isMeanStep ? 'text-amber-300' : showMean ? 'text-sky-300' : 'text-slate-600'}`}>
            {showMean ? `= ${state.mean.toFixed(2)}` : '= —'}
          </span>
        </div>
        <div className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 transition-all duration-300 ${
          isStdStep
            ? 'border-amber-400 bg-amber-950/35 text-amber-100 ring-1 ring-amber-400/50'
            : showStd
              ? 'border-sky-500/35 bg-slate-900/70 text-slate-200'
              : 'border-slate-800/80 bg-slate-900/40 text-slate-600'
        }`}>
          <span className="truncate">σ = √(mean((x − μ)²) + ε)</span>
          <span className={`shrink-0 font-bold tabular-nums ${isStdStep ? 'text-amber-300' : showStd ? 'text-sky-300' : 'text-slate-600'}`}>
            {showStd ? `= ${state.std.toFixed(2)}` : '= —'}
          </span>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2 font-mono text-[10px]">
        {/* Before */}
        <div className={`rounded-lg border p-2.5 space-y-1.5 transition-all duration-300 ${isMeanStep || isStdStep ? 'border-amber-400/60 bg-slate-900/70' : 'border-slate-800 bg-slate-900/50'}`}>
          <div className="flex items-center justify-between text-slate-300">
            <span className="font-sans text-[11px] font-semibold text-indigo-300">Before: Raw x</span>
            <span className={isMeanStep ? 'font-bold text-amber-300' : ''}>μ={showMean ? state.mean.toFixed(2) : '—'}</span>
          </div>
          <div className="space-y-1">
            {state.input.map((v, i) => {
              const widthPct = Math.max(4, Math.round((Math.abs(v) / rawMaxAbs) * 50));
              const isPos = v >= 0;
              return (
                <div key={i} className="flex items-center gap-2">
                  <span className="w-5 text-slate-500">d{i}</span>
                  <div className="relative h-3 flex-1 rounded bg-slate-950/80">
                    <div className="absolute inset-y-0 left-1/2 w-px bg-slate-700" />
                    {showMean && (
                      <div
                        style={{ left: `${meanPct}%` }}
                        className={`absolute inset-y-0 w-0.5 transition-all duration-300 ${isMeanStep || isStdStep ? 'bg-amber-400' : 'bg-amber-400/50'}`}
                        title={`μ = ${state.mean.toFixed(2)}`}
                      />
                    )}
                    <div
                      style={{
                        width: `${widthPct}%`,
                        left: isPos ? '50%' : `${50 - widthPct}%`,
                      }}
                      className={`absolute inset-y-0.5 rounded-sm ${isPos ? 'bg-indigo-400/85' : 'bg-rose-400/75'}`}
                    />
                  </div>
                  <span className="w-10 text-right tabular-nums text-slate-200">{v.toFixed(2)}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* After */}
        <div className="rounded-lg border border-slate-800 bg-slate-900/50 p-2.5 space-y-1.5">
          <div className="flex items-center justify-between text-slate-300">
            <span className="font-sans text-[11px] font-semibold text-sky-300">After: LayerNorm(x)</span>
            <span>{showNorm ? 'μ=0.00 · σ=1.00' : '—'}</span>
          </div>
          <div className="space-y-1">
            {state.normalized.map((v, i) => {
              const clamped = Math.min(normMaxAbs, Math.abs(v));
              const widthPct = showNorm ? Math.max(4, Math.round((clamped / normMaxAbs) * 50)) : 0;
              const isPos = v >= 0;
              return (
                <div key={i} className="flex items-center gap-2">
                  <span className="w-5 text-slate-500">d{i}</span>
                  <div className="relative h-3 flex-1 rounded bg-slate-950/80">
                    <div className="absolute inset-y-0 left-1/2 w-px bg-sky-500/60" />
                    {showNorm && (
                      <div
                        style={{
                          width: `${widthPct}%`,
                          left: isPos ? '50%' : `${50 - widthPct}%`,
                        }}
                        className={`absolute inset-y-0.5 rounded-sm transition-all duration-300 ${isPos ? 'bg-emerald-400/85' : 'bg-sky-400/85'}`}
                      />
                    )}
                  </div>
                  <span className={`w-10 text-right tabular-nums ${showNorm ? 'text-slate-100' : 'text-slate-600'}`}>
                    {showNorm ? v.toFixed(2) : '—'}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

function GradBars({ state }: { state: ResidualNormSnapshot }) {
  const showGrads = state.phase === 'gradients';
  return (
    <div data-testid="grad-bars" className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-emerald-300">Gradient Norm Across {state.gradNorms.length} Layers</span>
        <div className="flex items-center gap-3 font-mono text-[10px] text-slate-400">
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-emerald-400" />Skip ON</span>
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-rose-400" />No Skip</span>
          <span className="hidden text-slate-500 sm:inline">d(x + f(x))/dx = 1 + df/dx</span>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {state.gradNorms.map((g, i) => {
          const isFilled = showGrads && (state.activeLayer === null || i <= state.activeLayer);
          const skipG = state.useResidual ? g : 0;
          const plainG = state.plainGradNorms[i];
          const primaryVal = state.useResidual ? g : plainG;
          return (
            <div key={i} className={`flex flex-col items-center gap-1 rounded-lg border p-2 font-mono text-[10px] transition-all duration-300 ${
              state.activeLayer === i ? 'border-amber-400 bg-amber-950/30 ring-1 ring-amber-400/50' : 'border-slate-800 bg-slate-900/60'
            }`}>
              <div className="flex h-20 w-full items-end justify-center gap-1.5">
                {state.useResidual ? (
                  <>
                    <div style={{ height: isFilled ? `${Math.max(4, Math.round(skipG * 100))}%` : '4%' }} className={`w-3 rounded-t transition-all duration-300 ${isFilled ? 'bg-emerald-400' : 'bg-slate-800/80'}`} title="Skip ON" />
                    <div style={{ height: isFilled ? `${Math.max(4, Math.round(plainG * 100))}%` : '4%' }} className={`w-2.5 rounded-t transition-all duration-300 ${isFilled ? 'bg-rose-500/55' : 'bg-slate-800/60'}`} title="No Skip" />
                  </>
                ) : (
                  <div style={{ height: isFilled ? `${Math.max(4, Math.round(plainG * 100))}%` : '4%' }} className={`w-3 rounded-t transition-all duration-300 ${isFilled ? 'bg-rose-400' : 'bg-slate-800/80'}`} title="No Skip" />
                )}
              </div>
              <span className={`tabular-nums ${isFilled ? 'text-slate-100' : 'text-slate-600'}`}>{isFilled ? primaryVal.toFixed(2) : '—'}</span>
              <span className="text-[9px] text-slate-500">L{i + 1}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function ResidualNormView({ onNavigate }: { onNavigate?: (tab: LlmTargetTab) => void } = {}) {
  const [scenarioId, setScenarioId] = useState(RESIDUAL_SCENARIOS[0].id);
  const [useResidual, setUseResidual] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speedMs, setSpeedMs] = useState(DEFAULT_SPEED_MS);
  const scenario = RESIDUAL_SCENARIOS.find((s) => s.id === scenarioId) ?? RESIDUAL_SCENARIOS[0];
  const trace = useMemo(() => generateResidualNormTrace(scenario, useResidual), [scenario, useResidual]);
  const [stepIndex, setStepIndex] = useState(trace.steps.length - 1);
  const safeIdx = clampStepIndex(stepIndex, trace.steps.length);
  const step = trace.steps[safeIdx];
  const st = step.state;

  return (
    <div className="space-y-4">
      <ProblemBanner
        testId="residual-banner"
        title="Residual Connection & LayerNorm"
        realWorldUses="ResNet, GPT-2/3/4, Llama (RMSNorm + Residual), BERT"
        goal="Stabilize activation scales with LayerNorm (μ=0, σ=1) and create a direct identity highway (x + sublayer(x)) so gradients flow cleanly across dozens of layers."
        whenToUse="Use in deep neural networks (6–100+ layers) where un-normalized activations explode/drift and gradients vanish without skip connections."
        howToRead="Top row shows the Pre-Norm Residual pipeline (x → LayerNorm → delta → x + delta) with the skip highway overhead. Middle row compares raw vs normalized distributions around 0. Bottom row compares gradient flow across 6 layers."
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
          <span
            data-testid="norm-stats"
            className={`rounded-md border px-2.5 py-1 font-mono transition-all duration-300 ${
              safeIdx === 1 || safeIdx === 2
                ? 'border-amber-400 bg-amber-950/40 text-amber-200'
                : 'border-transparent bg-slate-800 text-sky-300'
            }`}
          >
            μ = {safeIdx >= 1 ? st.mean.toFixed(2) : '—'} · σ = {safeIdx >= 2 ? st.std.toFixed(2) : '—'}
          </span>
        </div>
        <FlowDiagram state={st} stepIndex={safeIdx} onNavigate={onNavigate} />
        <NormScalePanel state={st} stepIndex={safeIdx} />
        <GradBars state={st} />
      </section>
      <PlaybackControls stepIndex={safeIdx} totalSteps={trace.steps.length} isPlaying={isPlaying} speedMs={speedMs} narration={step.description} onStepChange={setStepIndex} onPlayingChange={setIsPlaying} onSpeedChange={setSpeedMs} />
      <CodePanel template={RESIDUAL_NORM_CODE} activeLineId={activeResidualNormLine(st)} />
    </div>
  );
}
