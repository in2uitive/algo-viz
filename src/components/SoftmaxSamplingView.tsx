import { useMemo, useState } from 'react';
import { activeSoftmaxLine, SOFTMAX_CODE } from '../engine/pseudocode';
import { generateSoftmaxSamplingTrace, SOFTMAX_SCENARIOS, type SoftmaxSnapshot } from '../engine/softmaxSampling';
import { DEFAULT_SPEED_MS, clampStepIndex } from '../engine/trace';
import { CodePanel } from './CodePanel';
import { PlaybackControls } from './PlaybackControls';
import { ProblemBanner } from './ProblemBanner';

function ProbBars({ state }: { state: SoftmaxSnapshot }) {
  return (
    <div data-testid="prob-bars" className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-2 font-mono text-xs">
      {state.tokens.map((tok, i) => {
        const prob = state.finalProbs[i];
        const kept = state.keptMask[i];
        const isPicked = state.sampledToken === tok;
        const pct = Math.max(0, Math.min(100, prob * 100));
        const barColor = isPicked ? 'bg-amber-400' : kept ? 'bg-indigo-500' : 'bg-slate-700';
        return (
          <div key={tok} className={`grid grid-cols-[72px_1fr_84px] items-center gap-2 ${kept ? 'text-slate-200' : 'text-slate-500 opacity-55'}`}>
            <span className="truncate font-semibold">{tok}</span>
            <div className="h-5 overflow-hidden rounded bg-slate-900">
              <div style={{ width: `${pct}%` }} className={`h-full transition-all duration-150 ${barColor}`} />
            </div>
            <span className="text-right tabular-nums">{pct.toFixed(1)}% <span className="text-[10px] text-slate-500">({state.rawLogits[i].toFixed(1)})</span></span>
          </div>
        );
      })}
    </div>
  );
}

export function SoftmaxSamplingView() {
  const [scenarioId, setScenarioId] = useState(SOFTMAX_SCENARIOS[0].id);
  const [temperature, setTemperature] = useState(1.0);
  const [topK, setTopK] = useState(5);
  const [topP, setTopP] = useState(0.9);
  const [roll, setRoll] = useState(0.25);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speedMs, setSpeedMs] = useState(DEFAULT_SPEED_MS);
  const scenario = SOFTMAX_SCENARIOS.find((s) => s.id === scenarioId) ?? SOFTMAX_SCENARIOS[0];
  const trace = useMemo(
    () => generateSoftmaxSamplingTrace(scenario, temperature, topK, topP, roll),
    [scenario, temperature, topK, topP, roll],
  );
  const [stepIndex, setStepIndex] = useState(trace.steps.length - 1);
  const safeIdx = clampStepIndex(stepIndex, trace.steps.length);
  const step = trace.steps[safeIdx];

  return (
    <div className="space-y-4">
      <ProblemBanner
        testId="softmax-banner"
        title="Output Softmax & Token Sampling"
        realWorldUses="LM decoding in ChatGPT, Claude, Gemini, Llama, vLLM"
        goal="Convert raw vocabulary logits into a probability distribution via temperature scaling, top-k / top-p nucleus filtering, and numerically stable softmax, then sample the next token."
        whenToUse="Use low temperature / top-k=1 for deterministic code and factual answers (greedy); raise temperature (0.7–1.2) and top-p (0.9) for creative brainstorming and varied prose."
        howToRead="Indigo bars = eligible tokens after filtering, dimmed gray = masked out, amber = sampled next token. Parentheses show raw unscaled logit."
        scenarios={SOFTMAX_SCENARIOS}
        activeScenarioId={scenarioId}
        onSelectScenario={(id) => {
          const nextSc = SOFTMAX_SCENARIOS.find((s) => s.id === id) ?? SOFTMAX_SCENARIOS[0];
          setScenarioId(nextSc.id); setIsPlaying(false); setStepIndex(generateSoftmaxSamplingTrace(nextSc, temperature, topK, topP, roll).steps.length - 1);
        }}
      />
      <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 space-y-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-1.5 text-slate-300">
              Temp ({temperature.toFixed(1)})
              <input aria-label="Temperature" type="range" min={0.1} max={2.0} step={0.1} value={temperature} onChange={(e) => setTemperature(Number(e.target.value))} className="w-20 accent-indigo-500" />
            </label>
            <label className="flex items-center gap-1.5 text-slate-300">
              Top-k
              <select aria-label="Top-k" value={topK} onChange={(e) => setTopK(Number(e.target.value))} className="rounded-md border border-slate-700 bg-slate-800 px-2 py-1 font-mono text-slate-100">
                {[1, 2, 3, 4, 5, 7].map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
            </label>
            <label className="flex items-center gap-1.5 text-slate-300">
              Top-p ({topP.toFixed(2)})
              <input aria-label="Top-p" type="range" min={0.1} max={1.0} step={0.05} value={topP} onChange={(e) => setTopP(Number(e.target.value))} className="w-20 accent-emerald-500" />
            </label>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => { setRoll(Math.random()); setStepIndex(trace.steps.length - 1); setIsPlaying(false); }} className="rounded-md bg-amber-600 px-3 py-1.5 font-medium text-white hover:bg-amber-500">
              Sample Next Token
            </button>
            {step.state.sampledToken && (
              <span data-testid="sampled-token" className="rounded-md border border-amber-400/50 bg-amber-950/60 px-2.5 py-1 font-mono text-amber-200">
                Sampled: &quot;{step.state.sampledToken}&quot;
              </span>
            )}
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-2 font-mono text-xs text-slate-300">
          Prompt: <span className="text-slate-100">&quot;{scenario.prompt}</span>{' '}
          <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-amber-200">{step.state.sampledToken ?? '___'}</span>
          <span className="text-slate-100">&quot;</span>
        </div>
        <ProbBars state={step.state} />
      </section>
      <PlaybackControls stepIndex={safeIdx} totalSteps={trace.steps.length} isPlaying={isPlaying} speedMs={speedMs} narration={step.description} onStepChange={setStepIndex} onPlayingChange={setIsPlaying} onSpeedChange={setSpeedMs} />
      <CodePanel template={SOFTMAX_CODE} activeLineId={activeSoftmaxLine(step.state)} />
    </div>
  );
}
