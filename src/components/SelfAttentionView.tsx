import { useMemo, useState } from 'react';
import { activeSelfAttentionLine, SELF_ATTENTION_CODE } from '../engine/pseudocode';
import { ATTENTION_SCENARIOS, generateSelfAttentionTrace, type Matrix, type SelfAttentionSnapshot } from '../engine/selfAttention';
import { DEFAULT_SPEED_MS, clampStepIndex } from '../engine/trace';
import { CodePanel } from './CodePanel';
import { PlaybackControls } from './PlaybackControls';
import { ProblemBanner } from './ProblemBanner';

function cellDisplay(state: SelfAttentionSnapshot, i: number, j: number): { text: string; bg: string } {
  if (state.phase === 'qkv') return { text: '—', bg: 'rgba(30,41,59,0.5)' };
  if (state.phase === 'scores' && state.activeRow !== null) {
    if (i > state.activeRow || (i === state.activeRow && state.activeCol !== null && j > state.activeCol)) {
      return { text: '—', bg: 'rgba(30,41,59,0.5)' };
    }
  }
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

function QkvMatrix({ title, accent, tokens, matrix, activeRow, activeCol, visible, tintRgb, highlightAll }: {
  title: string;
  accent: string;
  tokens: readonly string[];
  matrix: Matrix;
  activeRow: number | null;
  activeCol?: number | null;
  visible: (rowIdx: number, colIdx: number) => boolean;
  tintRgb: string;
  highlightAll?: boolean;
}) {
  const cols = matrix[0]?.length ?? 0;
  return (
    <div className={`min-w-0 rounded-xl border bg-slate-950/75 p-2.5 space-y-1.5 transition-all duration-300 ${highlightAll ? 'border-amber-400/60 ring-1 ring-amber-400/30' : 'border-slate-800'}`}>
      <div className={`text-[11px] font-semibold ${accent}`}>{title}</div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[180px] table-fixed border-separate border-spacing-0.5 text-center font-mono text-[10px]">
          <thead>
            <tr>
              <th className="w-12 px-1 py-0.5 text-left text-slate-500">tok</th>
              {Array.from({ length: cols }, (_, d) => (
                <th key={d} className={`rounded py-0.5 transition-all duration-300 ${activeCol === d ? 'bg-amber-500/25 text-amber-100 ring-1 ring-amber-400/60' : 'bg-slate-800/80 text-slate-400'}`}>d{d}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {tokens.map((tok, i) => {
              const isRowAct = activeRow === i && (activeCol === undefined || activeCol === null);
              return (
                <tr key={`${tok}-${i}`}>
                  <th className={`truncate rounded px-1 py-1 text-left whitespace-nowrap ${isRowAct || activeRow === i ? 'bg-amber-500/25 text-amber-100 ring-1 ring-amber-400/60' : 'bg-slate-800/50 text-slate-300'}`}>{tok}</th>
                  {Array.from({ length: cols }, (_, d) => {
                    const show = visible(i, d);
                    const val = matrix[i]?.[d] ?? 0;
                    const alpha = Math.min(0.65, Math.max(0.12, Math.abs(val) * 0.55));
                    const isExact = activeRow === i && activeCol === d;
                    const isColOnly = activeRow === null && activeCol === d;
                    const cellHi = isExact
                      ? 'ring-2 ring-amber-300 font-bold'
                      : isRowAct || isColOnly || Boolean(highlightAll)
                        ? 'ring-1 ring-amber-400/45'
                        : '';
                    return (
                      <td
                        key={d}
                        style={{ backgroundColor: show ? `rgba(${tintRgb},${alpha})` : 'rgba(30,41,59,0.45)' }}
                        className={`h-6 rounded px-0.5 tabular-nums text-slate-100 transition-all duration-300 ${cellHi}`}
                      >
                        {show ? val.toFixed(2) : '—'}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AttentionHeatmap({ state, queryIdx, onSelectQuery }: { state: SelfAttentionSnapshot; queryIdx: number; onSelectQuery: (i: number) => void }) {
  const title = state.phase === 'scores' || state.phase === 'mask' ? 'Scores (QKᵀ / √d_k)' : state.phase === 'qkv' ? 'Scores (pending Q, K)' : 'Attention Weights (softmax)';
  return (
    <div data-testid="attention-heatmap" className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/75 p-2.5 space-y-1.5">
      <div className="text-[11px] font-semibold text-indigo-300">{title}</div>
      <table className="w-full min-w-[290px] table-fixed border-separate border-spacing-1 text-center font-mono text-xs">
        <thead>
          <tr>
            <th className="w-16 px-1.5 py-1 text-left text-[10px] text-slate-500 sm:w-20">Q \ K</th>
            {state.tokens.map((tok, j) => <th key={j} className="truncate rounded bg-slate-800/80 px-1.5 py-1 text-sky-200">{tok}</th>)}
          </tr>
        </thead>
        <tbody>
          {state.tokens.map((tok, i) => {
            const isRowHi = state.activeRow !== null ? state.activeRow === i : queryIdx === i;
            return (
              <tr key={i}>
                <th className="text-left">
                  <button type="button" onClick={() => onSelectQuery(i)} className={`w-full truncate rounded px-1.5 py-1.5 text-left transition ${isRowHi ? 'bg-amber-500/25 text-amber-200 ring-1 ring-amber-400/60' : 'bg-slate-800/60 text-slate-300 hover:bg-slate-800'}`}>{tok}</button>
                </th>
                {state.tokens.map((_, j) => {
                  const { text, bg } = cellDisplay(state, i, j);
                  const isCellHi = state.phase === 'scores' && state.activeRow === i && state.activeCol === j;
                  const ringCls = isCellHi
                    ? 'ring-2 ring-amber-300 font-bold'
                    : isRowHi && state.phase !== 'scores'
                      ? 'ring-1 ring-amber-400/40'
                      : '';
                  return (
                    <td key={j} style={{ backgroundColor: bg }} className={`h-8 rounded px-1 py-1 tabular-nums text-slate-100 transition-all duration-300 ${ringCls}`}>{text}</td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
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
  const st = step.state;
  const isAllZero = (m: Matrix) => m.every((row) => row.every((v) => v === 0));
  const showK = !(st.phase === 'qkv' && isAllZero(st.k));
  const showV = !(st.phase === 'qkv' && isAllZero(st.v));
  const qActiveRow = st.phase === 'scores' ? st.activeRow : null;
  const kActiveRow = st.phase === 'scores' ? st.activeCol : null;
  const vActiveCol = st.phase === 'output' ? st.activeCol : null;
  const outActiveRow = st.phase === 'output' ? st.activeRow : null;
  const outActiveCol = st.phase === 'output' ? st.activeCol : null;

  return (
    <div className="space-y-4">
      <ProblemBanner
        testId="self-attn-banner"
        title="Self-Attention (Scaled Dot-Product Q, K, V)"
        realWorldUses="GPT, Claude, Llama, BERT, Vision Transformers"
        goal="Let every token look at relevant tokens in the sequence by comparing its Query (Q) against all Keys (K), normalizing scores with softmax, and mixing Values (V)."
        whenToUse="Use to capture long-range context across a sequence in parallel (replacing slow RNN loops). Enable Causal Mask for autoregressive text generation; disable for bidirectional encoders."
        howToRead="Top row shows Q, K, V projections filling in. Bottom row shows QKᵀ/√dₖ scores → causal mask → softmax weights × V = Output. Click any query token row to inspect it."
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
          <span className="rounded-md bg-slate-800 px-2.5 py-1 font-mono text-indigo-300">O(n² · d) · d_k={st.dk}</span>
        </div>
        <div className="grid gap-2.5 md:grid-cols-3">
          <QkvMatrix title="Q (Queries)" accent="text-sky-300" tokens={st.tokens} matrix={st.q} activeRow={qActiveRow} visible={() => true} tintRgb="56,189,248" />
          <QkvMatrix title="K (Keys)" accent="text-violet-300" tokens={st.tokens} matrix={st.k} activeRow={kActiveRow} visible={() => showK} tintRgb="167,139,250" />
          <QkvMatrix title="V (Values)" accent="text-emerald-300" tokens={st.tokens} matrix={st.v} activeRow={null} activeCol={vActiveCol} visible={() => showV} tintRgb="52,211,153" />
        </div>
        <div className="grid gap-2.5 lg:grid-cols-[1.25fr_1fr]">
          <AttentionHeatmap state={st} queryIdx={safeQuery} onSelectQuery={setQueryIdx} />
          <QkvMatrix
            title="Output (weights @ V)"
            accent="text-amber-300"
            tokens={st.tokens}
            matrix={st.output}
            activeRow={outActiveRow}
            activeCol={outActiveCol}
            visible={(i, j) => st.phase === 'output' && (st.activeRow === null || i < st.activeRow || (i === st.activeRow && (st.activeCol === null || j <= st.activeCol)))}
            tintRgb="251,191,36"
          />
        </div>
      </section>
      <PlaybackControls stepIndex={safeIdx} totalSteps={trace.steps.length} isPlaying={isPlaying} speedMs={speedMs} narration={step.description} onStepChange={setStepIndex} onPlayingChange={setIsPlaying} onSpeedChange={setSpeedMs} />
      <CodePanel template={SELF_ATTENTION_CODE} activeLineId={activeSelfAttentionLine(st)} />
    </div>
  );
}
