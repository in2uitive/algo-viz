import { useMemo, useState } from 'react';
import { activeSoftmaxLine, SOFTMAX_CODE } from '../engine/pseudocode';
import { generateSoftmaxSamplingTrace, SOFTMAX_SCENARIOS, type SoftmaxPhase, type SoftmaxSnapshot } from '../engine/softmaxSampling';
import { DEFAULT_SPEED_MS, clampStepIndex } from '../engine/trace';
import { CodePanel } from './CodePanel';
import { PlaybackControls } from './PlaybackControls';
import { ProblemBanner } from './ProblemBanner';

const STAGES: readonly { phase: SoftmaxPhase; label: string }[] = [
  { phase: 'logits', label: '1. Logits' },
  { phase: 'temp', label: '2. ÷ Temp' },
  { phase: 'topk', label: '3. Top-k' },
  { phase: 'topp', label: '4. Top-p' },
  { phase: 'softmax', label: '5. Softmax' },
  { phase: 'sample', label: '6. Sample' },
];

const SEGMENT_COLORS = [
  'bg-indigo-500/85',
  'bg-sky-500/85',
  'bg-violet-500/85',
  'bg-emerald-500/85',
  'bg-cyan-500/85',
  'bg-teal-500/85',
  'bg-fuchsia-500/85',
];

function StageStrip({ activePhase }: { activePhase: SoftmaxPhase }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
      {STAGES.map((stage, idx) => {
        const isActive = stage.phase === activePhase;
        const activeIdx = STAGES.findIndex((s) => s.phase === activePhase);
        const isDone = idx < activeIdx;
        return (
          <div key={stage.phase} className="flex items-center gap-1.5">
            <span className={`rounded-md border px-2 py-0.5 transition-all duration-300 ${
              isActive
                ? 'border-amber-400 bg-amber-950/40 font-semibold text-amber-200 ring-1 ring-amber-400/50'
                : isDone
                  ? 'border-indigo-500/40 bg-indigo-950/35 text-indigo-200'
                  : 'border-slate-800 bg-slate-900/50 text-slate-500'
            }`}>
              {stage.label}
            </span>
            {idx < STAGES.length - 1 && <span className="text-slate-600">→</span>}
          </div>
        );
      })}
    </div>
  );
}

function TokenTable({ state, stepIndex }: { state: SoftmaxSnapshot; stepIndex: number }) {
  const showScaled = stepIndex >= 2;
  const showTopK = state.phase === 'topk' || state.phase === 'topp' || state.phase === 'softmax' || state.phase === 'sample';
  const showTopP = state.phase === 'topp' || state.phase === 'softmax' || state.phase === 'sample';
  const isSample = state.phase === 'sample';

  // Compute cumulative probabilities in descending logit order for the display column.
  const order = state.tokens.map((_, i) => i).sort((a, b) => state.scaledLogits[b] - state.scaledLogits[a]);
  const cumMap = new Array<number>(state.tokens.length).fill(0);
  let acc = 0;
  for (const idx of order) {
    if (state.keptMask[idx]) {
      acc += state.finalProbs[idx];
      cumMap[idx] = Math.min(1, acc);
    }
  }

  return (
    <div data-testid="prob-bars" className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/75 p-2.5">
      <table className="w-full min-w-[500px] table-fixed border-separate border-spacing-y-1 font-mono text-[11px]">
        <thead>
          <tr className="text-[10px] text-slate-500">
            <th className="w-20 px-1.5 pb-1 text-left">token</th>
            <th className="w-14 pb-1 text-right">logit</th>
            <th className={`w-16 pb-1 text-right ${state.phase === 'temp' ? 'text-amber-300' : ''}`}>z / T</th>
            <th className="px-2 pb-1 text-left">probability</th>
            <th className="w-14 pb-1 text-right">prob</th>
            <th className={`w-14 pb-1 text-right ${showTopP ? 'text-emerald-300' : ''}`}>cum p</th>
            <th className="w-16 pb-1 text-center">status</th>
          </tr>
        </thead>
        <tbody>
          {state.tokens.map((tok, i) => {
            const prob = state.finalProbs[i];
            const kept = state.keptMask[i];
            const isPicked = state.sampledToken === tok;
            const pct = Math.max(0, Math.min(100, prob * 100));
            const barColor = isPicked ? 'bg-amber-400' : kept ? 'bg-indigo-500' : 'bg-slate-700/70';
            const badge = isPicked
              ? 'PICKED'
              : !kept
                ? 'MASKED'
                : isSample
                  ? 'ELIGIBLE'
                  : showTopP
                    ? 'NUCLEUS'
                    : showTopK
                      ? 'TOP-K'
                      : 'ACTIVE';
            const badgeCls = isPicked
              ? 'bg-amber-500/25 text-amber-200 ring-1 ring-amber-400/70'
              : !kept
                ? 'bg-slate-900 text-slate-600'
                : showTopP
                  ? 'bg-emerald-950/60 text-emerald-300'
                  : 'bg-slate-800/80 text-slate-300';

            return (
              <tr
                key={tok}
                className={`rounded transition-all duration-300 ${
                  isPicked
                    ? 'bg-amber-950/30 text-amber-100'
                    : kept
                      ? 'text-slate-200'
                      : 'text-slate-500 opacity-55'
                }`}
              >
                <td className={`truncate rounded-l px-1.5 py-1.5 font-semibold ${isPicked ? 'text-amber-200' : ''}`}>{tok}</td>
                <td className="py-1.5 text-right tabular-nums text-slate-400">{state.rawLogits[i].toFixed(1)}</td>
                <td className={`py-1.5 text-right tabular-nums ${showScaled ? 'text-sky-300' : 'text-slate-600'}`}>
                  {showScaled ? state.scaledLogits[i].toFixed(2) : '—'}
                </td>
                <td className="px-2 py-1.5">
                  <div className="h-4 overflow-hidden rounded bg-slate-900/90 ring-1 ring-slate-800/80">
                    <div style={{ width: `${pct}%` }} className={`h-full transition-all duration-200 ${barColor}`} />
                  </div>
                </td>
                <td className="py-1.5 text-right font-semibold tabular-nums">{pct.toFixed(1)}%</td>
                <td className={`py-1.5 text-right tabular-nums ${kept && showTopP ? 'text-emerald-300' : 'text-slate-600'}`}>
                  {kept && showTopP ? `${(cumMap[i] * 100).toFixed(0)}%` : '—'}
                </td>
                <td className="rounded-r px-1 py-1.5 text-center">
                  <span className={`inline-block w-full rounded py-0.5 text-[9px] font-semibold tracking-tight ${badgeCls}`}>
                    {badge}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function SamplingRuler({ state }: { state: SoftmaxSnapshot }) {
  const order = state.tokens.map((_, i) => i).sort((a, b) => state.finalProbs[b] - state.finalProbs[a]);
  const segments = order
    .map((idx) => ({
      idx,
      token: state.tokens[idx],
      prob: state.finalProbs[idx],
      kept: state.keptMask[idx],
    }))
    .filter((s) => s.kept && s.prob > 0.001);

  const isSample = state.phase === 'sample';
  const showTopP = state.phase === 'topp' || state.phase === 'softmax' || state.phase === 'sample';
  const rollPct = Math.max(0, Math.min(100, state.sampleRoll * 100));
  const topPPct = Math.max(0, Math.min(100, state.topP * 100));

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-amber-300">Cumulative Probability Ruler &amp; Sampling Roll</span>
        <span className="font-mono text-[10px] text-slate-400">
          top-p = {(state.topP * 100).toFixed(0)}% · roll r = <span className={isSample ? 'font-bold text-amber-300' : 'text-slate-300'}>{isSample ? state.sampleRoll.toFixed(2) : '—'}</span>
        </span>
      </div>
      <div className="relative pt-3 pb-1">
        <div className="flex h-6 w-full overflow-hidden rounded-md border border-slate-700 bg-slate-900">
          {segments.map((seg, sIdx) => {
            const isPicked = state.sampledToken === seg.token;
            const widthPct = seg.prob * 100;
            return (
              <div
                key={seg.token}
                style={{ width: `${widthPct}%` }}
                title={`${seg.token}: ${(seg.prob * 100).toFixed(1)}%`}
                className={`flex h-full items-center justify-center overflow-hidden border-r border-slate-950/60 px-0.5 font-mono text-[9px] font-semibold text-white transition-all duration-200 ${
                  isPicked ? 'bg-amber-400 text-slate-950' : SEGMENT_COLORS[sIdx % SEGMENT_COLORS.length]
                }`}
              >
                {widthPct >= 10 ? seg.token : ''}
              </div>
            );
          })}
        </div>
        {/* Top-p cutoff marker */}
        {showTopP && (
          <div style={{ left: `${topPPct}%` }} className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-emerald-400/80" title={`Top-p cutoff: ${topPPct.toFixed(0)}%`}>
            <span className="absolute -top-0.5 -translate-x-1/2 rounded bg-emerald-950 px-1 font-mono text-[8px] text-emerald-300">p</span>
          </div>
        )}
        {/* Sample roll marker */}
        {isSample && (
          <div style={{ left: `${rollPct}%` }} className="pointer-events-none absolute top-1 bottom-0 w-0.5 bg-amber-300 shadow-[0_0_8px_rgba(251,191,36,0.9)]">
            <span className="absolute -top-2 -translate-x-1/2 rounded bg-amber-400 px-1 font-mono text-[8px] font-bold text-slate-950">r</span>
          </div>
        )}
      </div>
      <div className="flex justify-between font-mono text-[9px] text-slate-500">
        <span>0%</span>
        <span>25%</span>
        <span>50%</span>
        <span>75%</span>
        <span>100%</span>
      </div>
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
  const st = step.state;

  return (
    <div className="space-y-4">
      <ProblemBanner
        testId="softmax-banner"
        title="Output Softmax & Token Sampling"
        realWorldUses="LM decoding in ChatGPT, Claude, Gemini, Llama, vLLM"
        goal="Convert raw vocabulary logits into a probability distribution via temperature scaling, top-k / top-p nucleus filtering, and numerically stable softmax, then sample the next token."
        whenToUse="Use low temperature / top-k=1 for deterministic code and factual answers (greedy); raise temperature (0.7–1.2) and top-p (0.9) for creative brainstorming and varied prose."
        howToRead="Step through Logits → ÷ Temp → Top-k → Top-p → Softmax → Sample. Watch raw vs scaled logits (z/T), cumulative probability (cum p), and the sampling pin r landing inside a token segment on the 0–100% ruler."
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
            <span
              data-testid="sampled-token"
              className={`min-w-[120px] rounded-md border px-2.5 py-1 text-center font-mono ${
                st.sampledToken
                  ? 'border-amber-400/50 bg-amber-950/60 text-amber-200'
                  : 'border-slate-800 bg-slate-900/60 text-slate-500'
              }`}
            >
              {st.sampledToken ? `Sampled: "${st.sampledToken}"` : 'Sampled: —'}
            </span>
          </div>
        </div>
        <StageStrip activePhase={st.phase} />
        <div className="rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-2 font-mono text-xs text-slate-300">
          Prompt: <span className="text-slate-100">&quot;{scenario.prompt}</span>{' '}
          <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-amber-200">{st.sampledToken ?? '___'}</span>
          <span className="text-slate-100">&quot;</span>
        </div>
        <TokenTable state={st} stepIndex={safeIdx} />
        <SamplingRuler state={st} />
      </section>
      <PlaybackControls stepIndex={safeIdx} totalSteps={trace.steps.length} isPlaying={isPlaying} speedMs={speedMs} narration={step.description} onStepChange={setStepIndex} onPlayingChange={setIsPlaying} onSpeedChange={setSpeedMs} />
      <CodePanel template={SOFTMAX_CODE} activeLineId={activeSoftmaxLine(st)} />
    </div>
  );
}
