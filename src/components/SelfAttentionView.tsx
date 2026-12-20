import { useMemo, useState } from 'react';
import { activeSelfAttentionLine, SELF_ATTENTION_CODE } from '../engine/pseudocode';
import { ATTENTION_SCENARIOS, generateSelfAttentionTrace, type SelfAttentionSnapshot } from '../engine/selfAttention';
import { DEFAULT_SPEED_MS, clampStepIndex } from '../engine/trace';
import { CodePanel } from './CodePanel';
import { PlaybackControls } from './PlaybackControls';
import { ProblemBanner } from './ProblemBanner';

function cellDisplay(state: SelfAttentionSnapshot, i: number, j: number): { text: string; bg: string } {
  if (state.phase === 'qkv') return { text: '—', bg: 'rgba(30,41,59,0.5)' };
  if (state.phase === 'scores' && state.activeRow !== null && i > state.activeRow) return { text: '—', bg: 'rgba(30,41,59,0.5)' };
  if (state.phase === 'scores' || state.phase === 'mask') {
    const s = state.scores[i][j];
    if (!Number.isFinite(s)) return { text: '-∞', bg: 'rgba(15,23,42,0.9)' };
    return { text: s.toFixed(2), bg: `rgba(56,189,248,${Math.min(0.65, Math.max(0.12, (s + 0.5) / 2.2))})` };
  }
  if (state.phase === 'softmax' && state.activeRow !== null && i > state.activeRow) return { text: '—', bg: 'rgba(30,41,59,0.5)' };
  const w = state.weights[i][j];
  if (state.causalMask && j > i) return { text: '0.00', bg: 'rgba(15,23,42,0.9)' };
  return { text: w.toFixed(2), bg: `rgba(99,102,241,${Math.min(0.9, Math.max(0.1, w))})` };
}

function AttentionHeatmap({ state, queryIdx, onSelectQuery }: { state: SelfAttentionSnapshot; queryIdx: number; onSelectQuery: (i: number) => void }) {
  return (
    <div data-testid="attention-heatmap" className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/70 p-3">
      <table className="w-full min-w-[320px] table-fixed border-separate border-spacing-1 text-center font-mono text-xs">
        <thead>
          <tr>
            <th className="w-20 px-2 py-1 text-left text-[11px] text-slate-500 sm:w-24">Q \ K</th>
            {state.tokens.map((tok, j) => <th key={j} className="truncate rounded bg-slate-800/80 px-2 py-1 text-sky-200">{tok}</th>)}
          </tr>
        </thead>
        <tbody>
          {state.tokens.map((tok, i) => (
            <tr key={i}>
              <th className="text-left">
                <button type="button" onClick={() => onSelectQuery(i)} className={`w-full truncate rounded px-2 py-1.5 text-left transition ${queryIdx === i || state.activeRow === i ? 'bg-amber-500/25 text-amber-200 ring-1 ring-amber-400/60' : 'bg-slate-800/60 text-slate-300 hover:bg-slate-800'}`}>{tok}</button>
              </th>
              {state.tokens.map((_, j) => {
                const { text, bg } = cellDisplay(state, i, j);
                return (
                  <td key={j} style={{ backgroundColor: bg }} className={`h-9 rounded px-2 py-1.5 tabular-nums text-slate-100 transition ${queryIdx === i || state.activeRow === i ? 'ring-1 ring-amber-400/40' : ''}`}>{text}</td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function VectorReadout({ state, queryIdx }: { state: SelfAttentionSnapshot; queryIdx: number }) {
  const fmt = (row: readonly number[]) => `[${row.map((v) => v.toFixed(2)).join(', ')}]`;
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-2 font-mono text-xs">
      <div className="font-semibold text-amber-300">Active Query: &quot;{state.tokens[queryIdx]}&quot;</div>
      <div className="text-slate-300"><span className="text-sky-300">Q[{queryIdx}]</span> = {fmt(state.q[queryIdx])}</div>
      <div className="text-slate-300"><span className="text-violet-300">K[{queryIdx}]</span> = {fmt(state.k[queryIdx])}</div>
      <div className="text-slate-300"><span className="text-emerald-300">V[{queryIdx}]</span> = {fmt(state.v[queryIdx])}</div>
      <div className="border-t border-slate-800 pt-2 text-slate-200">
        <span className="text-indigo-300">Output[{queryIdx}]</span> = {state.phase === 'output' ? fmt(state.output[queryIdx]) : 'pending weights @ V'}
      </div>
    </div>
  );
}

export function SelfAttentionView() {
  const [scenarioId, setScenarioId] = useState(ATTENTION_SCENARIOS[0].id);
  const [causalMask, setCausalMask] = useState(true);
  const [queryIdx, setQueryIdx] = useState(ATTENTION_SCENARIOS[0].tokens.length - 1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speedMs, setSpeedMs] = useState(DEFAULT_SPEED_MS);
  const scenario = ATTENTION_SCENARIOS.find((s) => s.id === scenarioId) ?? ATTENTION_SCENARIOS[0];
  const trace = useMemo(() => generateSelfAttentionTrace(scenario, causalMask), [scenario, causalMask]);
  const [stepIndex, setStepIndex] = useState(trace.steps.length - 1);
  const safeIdx = clampStepIndex(stepIndex, trace.steps.length);
  const step = trace.steps[safeIdx];
  const safeQuery = Math.min(queryIdx, scenario.tokens.length - 1);

  return (
    <div className="space-y-4">
      <ProblemBanner
        testId="self-attn-banner"
        title="Self-Attention (Scaled Dot-Product Q, K, V)"
        realWorldUses="GPT, Claude, Llama, BERT, Vision Transformers"
        goal="Let every token look at relevant tokens in the sequence by comparing its Query (Q) against all Keys (K), normalizing scores with softmax, and mixing Values (V)."
        whenToUse="Use to capture long-range context across a sequence in parallel (replacing slow RNN loops). Enable Causal Mask for autoregressive text generation; disable for bidirectional encoders."
        howToRead="Rows = Query tokens (click to inspect vectors), Columns = Key tokens; brighter indigo = stronger attention weight. -∞ masks future tokens when Causal Mask is ON."
        scenarios={ATTENTION_SCENARIOS}
        activeScenarioId={scenarioId}
        onSelectScenario={(id) => {
          const nextSc = ATTENTION_SCENARIOS.find((s) => s.id === id) ?? ATTENTION_SCENARIOS[0];
          setScenarioId(nextSc.id); setIsPlaying(false); setStepIndex(generateSelfAttentionTrace(nextSc, causalMask).steps.length - 1);
        }}
      />
      <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 space-y-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => setCausalMask((v) => !v)} className={`rounded-md border px-3 py-1.5 font-medium transition ${causalMask ? 'border-indigo-400/60 bg-indigo-600 text-white' : 'border-slate-700 bg-slate-800 text-slate-300'}`}>
              Causal Mask: {causalMask ? 'ON' : 'OFF'}
            </button>
            <label className="flex items-center gap-1.5 text-slate-300">
              Query
              <select aria-label="Query token" value={safeQuery} onChange={(e) => setQueryIdx(Number(e.target.value))} className="rounded-md border border-slate-700 bg-slate-800 px-2 py-1 font-mono text-slate-100">
                {scenario.tokens.map((t, i) => <option key={`${t}-${i}`} value={i}>{t}</option>)}
              </select>
            </label>
          </div>
          <span className="rounded-md bg-slate-800 px-2.5 py-1 font-mono text-indigo-300">O(n² · d) · d_k={step.state.dk}</span>
        </div>
        <div className="grid gap-3 md:grid-cols-[1fr_280px]">
          <AttentionHeatmap state={step.state} queryIdx={safeQuery} onSelectQuery={setQueryIdx} />
          <VectorReadout state={step.state} queryIdx={safeQuery} />
        </div>
      </section>
      <PlaybackControls stepIndex={safeIdx} totalSteps={trace.steps.length} isPlaying={isPlaying} speedMs={speedMs} narration={step.description} onStepChange={setStepIndex} onPlayingChange={setIsPlaying} onSpeedChange={setSpeedMs} />
      <CodePanel template={SELF_ATTENTION_CODE} activeLineId={activeSelfAttentionLine(step.state)} />
    </div>
  );
}
