import { useMemo, useState } from 'react';
import { generateKvCacheTrace, KV_DIM, KV_SCENARIOS, type KvCacheSnapshot } from '../engine/kvCache';
import { activeKvCacheLine, KV_CACHE_CODE } from '../engine/pseudocode';
import { DEFAULT_SPEED_MS, clampStepIndex } from '../engine/trace';
import { CodePanel } from './CodePanel';
import { PlaybackControls } from './PlaybackControls';
import { ProblemBanner } from './ProblemBanner';

function VecStrip({ label, vec, accent }: { label: string; vec: readonly (number | null)[]; accent: string }) {
  return (
    <div className="flex items-center gap-1 font-mono text-[10px]">
      <span className={`w-12 shrink-0 font-semibold ${accent}`}>{label}</span>
      {vec.map((v, d) => (
        <span
          key={d}
          className={`w-10 rounded py-0.5 text-center tabular-nums ring-1 ${
            v !== null
              ? 'bg-slate-900/90 text-slate-100 ring-slate-700/80'
              : 'bg-slate-900/40 text-slate-600 ring-slate-800/70'
          }`}
        >
          {v !== null ? v.toFixed(2) : '—'}
        </span>
      ))}
    </div>
  );
}

function IncomingTokenLane({ state }: { state: KvCacheSnapshot }) {
  const isLookup = state.phase === 'lookup';
  const isAppend = state.phase === 'append';
  const isCompute = state.phase === 'compute';

  return (
    <div
      className={`rounded-xl border px-3 py-2.5 transition-all duration-300 ${
        isLookup
          ? 'border-amber-400/70 bg-amber-950/25'
          : isAppend
            ? 'border-emerald-400/50 bg-emerald-950/20'
            : isCompute
              ? 'border-rose-500/60 bg-rose-950/25'
              : 'border-slate-800 bg-slate-950/60'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wide text-slate-300">
            {state.phase === 'prefill'
              ? 'Prefill'
              : isLookup
                ? '1/2 Project new token'
                : isAppend
                  ? '2/2 Attend & append'
                  : 'Cache OFF · Recompute all'}
          </span>
          {state.activeToken ? (
            <span className="font-mono font-semibold text-amber-200">"{state.activeToken}"</span>
          ) : (
            <span className="text-slate-400">{state.promptCount} prompt tokens projected in parallel</span>
          )}
        </div>
        <span className="font-mono text-[11px] text-slate-300">
          {state.phase === 'prefill'
            ? `${state.promptCount} projections`
            : state.useCache
              ? isLookup
                ? '1 projection → append to slot #' + state.cachedTokens.length
                : `q_new reads ${state.cachedTokens.length} K/V slots`
              : `${state.stepOps} projections (wasted ${state.stepOps - 1})`}
        </span>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5">
        <VecStrip label="q_new" vec={state.activeQ ?? Array.from({ length: KV_DIM }, () => null)} accent="text-sky-300" />
        <VecStrip label="k_new" vec={state.activeK ?? Array.from({ length: KV_DIM }, () => null)} accent="text-violet-300" />
        <VecStrip label="v_new" vec={state.activeV ?? Array.from({ length: KV_DIM }, () => null)} accent="text-emerald-300" />
      </div>
    </div>
  );
}

function CacheMatrix({
  title,
  accent,
  tintRgb,
  rows,
  pendingVec,
  state,
}: {
  title: string;
  accent: string;
  tintRgb: string;
  rows: readonly (readonly number[])[];
  pendingVec: readonly number[] | null;
  state: KvCacheSnapshot;
}) {
  const totalSlots = Math.max(state.totalPlannedTokens, rows.length);
  const isLookup = state.phase === 'lookup';
  const isAppend = state.phase === 'append';
  const isCompute = state.phase === 'compute';

  return (
    <div className="min-w-0 rounded-xl border border-slate-800 bg-slate-950/75 p-2.5 space-y-1.5">
      <div className="flex items-center justify-between text-[11px]">
        <span className={`font-semibold ${accent}`}>{title}</span>
        <span className="font-mono text-[10px] text-slate-400">
          {rows.length}/{totalSlots} slots
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[270px] table-fixed border-separate border-spacing-0.5 text-center font-mono text-[10px]">
          <thead>
            <tr>
              <th className="w-14 px-1 py-0.5 text-left text-slate-500">tok</th>
              {Array.from({ length: KV_DIM }, (_, d) => (
                <th key={d} className="w-10 rounded bg-slate-800/80 py-0.5 text-slate-400">d{d}</th>
              ))}
              <th className="w-16 rounded bg-slate-800/60 py-0.5 text-slate-400">state</th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: totalSlots }, (_, i) => {
              const tok = state.cachedTokens[i];
              const isFilled = i < rows.length && tok !== undefined;
              const isPendingSlot = isLookup && i === rows.length && pendingVec !== null;
              const isNewlyAppended = isAppend && i === rows.length - 1;
              const isRecomputed = isCompute && isFilled;
              const isCachedRead = state.useCache && isFilled && !isNewlyAppended && state.phase !== 'prefill';

              const vec = isFilled ? rows[i] : isPendingSlot ? pendingVec : null;
              const badge = isPendingSlot
                ? '← NEW'
                : isNewlyAppended
                  ? 'NEW ✓'
                  : isRecomputed
                    ? 'RECOMP'
                    : isCachedRead
                      ? 'CACHED'
                      : isFilled
                        ? 'PREFILL'
                        : '—';

              const rowBorder = isPendingSlot
                ? 'ring-1 ring-amber-400/80 bg-amber-950/35 text-amber-100'
                : isNewlyAppended
                  ? 'ring-1 ring-amber-400/70 bg-amber-500/20 text-amber-100'
                  : isRecomputed
                    ? 'ring-1 ring-rose-500/50 bg-rose-950/40 text-rose-200'
                    : isCachedRead
                      ? 'bg-cyan-950/45 text-cyan-200'
                      : isFilled
                        ? 'bg-slate-800/70 text-slate-200'
                        : 'bg-slate-900/50 text-slate-600';

              return (
                <tr key={i}>
                  <th className={`truncate rounded px-1 py-0.5 text-left whitespace-nowrap ${rowBorder}`}>
                    {isFilled ? tok : isPendingSlot ? state.activeToken : `slot ${i}`}
                  </th>
                  {Array.from({ length: KV_DIM }, (_, d) => {
                    const val = vec?.[d];
                    const alpha = val !== undefined ? Math.min(0.65, Math.max(0.14, val * 0.6)) : 0;
                    const bg = isPendingSlot
                      ? 'rgba(251,191,36,0.18)'
                      : isRecomputed
                        ? 'rgba(244,63,94,0.22)'
                        : isFilled
                          ? `rgba(${tintRgb},${alpha})`
                          : 'rgba(15,23,42,0.55)';
                    return (
                      <td
                        key={d}
                        style={{ backgroundColor: bg }}
                        className={`h-5 rounded tabular-nums transition-all duration-300 ${
                          isPendingSlot ? 'ring-1 ring-dashed ring-amber-400/80 text-amber-100' : isNewlyAppended ? 'ring-1 ring-amber-300 text-amber-50' : isFilled ? 'text-slate-100' : 'text-slate-600'
                        }`}
                      >
                        {val !== undefined ? val.toFixed(2) : '·'}
                      </td>
                    );
                  })}
                  <td className={`h-5 rounded text-[9px] font-semibold tracking-tight ${rowBorder}`}>
                    {badge}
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

function AttentionReadPanel({ state }: { state: KvCacheSnapshot }) {
  const totalSlots = Math.max(state.totalPlannedTokens, state.cachedTokens.length);
  const isReading = state.attnWeights.length > 0 && state.outputVec !== null;
  const isStale = isReading && state.phase === 'lookup';
  const cachedUsed = isReading ? Math.max(0, state.attnWeights.length - 1) : 0;

  return (
    <div data-testid="kv-attention-read" className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-indigo-300">
          How Cached K &amp; V Are Used: <span className="font-mono font-normal text-slate-300">out_new = softmax(q_new · Kᵀ / √{KV_DIM}) · V</span>
        </span>
        <span className={`rounded border px-2 py-0.5 font-mono text-[10px] ${
          isStale
            ? 'border-slate-700 bg-slate-900/70 text-slate-300'
            : isReading
              ? 'border-indigo-400/50 bg-indigo-950/60 text-indigo-200'
              : 'border-slate-700 bg-slate-900/70 text-slate-400'
        }`}>
          {isStale
            ? 'Previous step · waiting for k_new, v_new'
            : isReading
              ? state.useCache
                ? `Reads ${cachedUsed} cached + 1 new slot`
                : `Reads ${state.attnWeights.length} recomputed slots`
              : state.phase === 'lookup'
                ? 'Waiting to append k_new, v_new'
                : 'Waiting for decode step'}
        </span>
      </div>

      <div className={`overflow-x-auto transition-opacity duration-300 ${isStale ? 'opacity-60' : 'opacity-100'}`}>
        <div
          className="grid gap-1 font-mono text-[10px]"
          style={{ gridTemplateColumns: `repeat(${Math.max(1, totalSlots)}, minmax(44px, 1fr))` }}
        >
          {Array.from({ length: totalSlots }, (_, i) => {
            const w = isReading && i < state.attnWeights.length ? state.attnWeights[i] : null;
            const tok = state.cachedTokens[i];
            const isNewSlot = isReading && !isStale && i === state.attnWeights.length - 1;
            const bg = w !== null ? `rgba(99,102,241,${Math.min(0.85, Math.max(0.14, w * 1.9))})` : 'rgba(15,23,42,0.55)';
            return (
              <div
                key={i}
                style={{ backgroundColor: bg }}
                className={`rounded-md border px-1 py-1 text-center transition-all duration-300 ${
                  isNewSlot
                    ? 'border-amber-400/80 text-amber-100'
                    : w !== null
                      ? state.useCache
                        ? 'border-cyan-500/40 text-slate-100'
                        : 'border-rose-500/40 text-slate-100'
                      : 'border-slate-800/80 text-slate-600'
                }`}
              >
                <div className="truncate text-[9px] opacity-85">{tok ?? `s${i}`}</div>
                <div className="font-semibold tabular-nums">{w !== null ? w.toFixed(2) : '—'}</div>
              </div>
            );
          })}
        </div>
      </div>

      <div className={`flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[10px] font-mono transition-opacity duration-300 ${isStale ? 'opacity-60' : 'opacity-100'}`}>
        <div className="flex items-center gap-2">
          <span className="text-slate-400">Weighted sum of V[0..{isReading ? state.attnWeights.length - 1 : 't'}] →</span>
          <VecStrip
            label="out_new"
            vec={state.outputVec ?? Array.from({ length: KV_DIM }, () => null)}
            accent="text-amber-300"
          />
        </div>
        <span className="text-slate-400">
          {isStale
            ? '→ previous step (updating next)'
            : isReading && state.activeToken
              ? `→ predicts token after "${state.activeToken}"`
              : '→ predicts next token'}
        </span>
      </div>
    </div>
  );
}

function WorkComparison({ state }: { state: KvCacheSnapshot }) {
  const activeDecodeIdx = state.activeDecodeIndex;
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-slate-200">Total Work Comparison (each block = 1 token QKV projection)</span>
        <span
          data-testid="kv-savings"
          className={`rounded border px-2 py-0.5 font-mono text-[11px] ${
            state.useCache
              ? 'border-emerald-500/40 bg-emerald-950/60 text-emerald-200'
              : 'border-rose-500/50 bg-rose-950/60 text-rose-200'
          }`}
        >
          {state.useCache
            ? `Cached: ${state.cachedOps} vs Uncached: ${state.uncachedOps} (${state.savedPercent}% saved)`
            : `Recomputed: ${state.uncachedOps} vs Cached: ${state.cachedOps} (${state.savedPercent}% wasted)`}
        </span>
      </div>
      <div className="grid gap-3 md:grid-cols-2 font-mono text-[10px]">
        <div className={`rounded-lg border p-2.5 space-y-1.5 ${state.useCache ? 'border-cyan-500/50 bg-cyan-950/15' : 'border-slate-800 bg-slate-900/40 opacity-80'}`}>
          <div className="flex items-center justify-between">
            <span className="font-sans text-[11px] font-semibold text-cyan-300">With KV Cache · O(n)</span>
            <span className="text-cyan-200">{state.cachedOps} proj</span>
          </div>
          <div className="space-y-1">
            {state.workHistory.map((entry, idx) => {
              const isActive = !entry.isPrefill && activeDecodeIdx !== null && idx - 1 === activeDecodeIdx;
              return (
                <div key={`${entry.label}-${idx}`} className={`flex items-center gap-2 rounded px-1 py-0.5 ${isActive ? 'bg-cyan-500/15 ring-1 ring-cyan-400/50' : ''}`}>
                  <span className={`w-20 shrink-0 truncate ${entry.completed ? 'text-slate-300' : 'text-slate-600'}`}>{entry.label}</span>
                  <div className="flex flex-1 flex-wrap items-center gap-0.5">
                    {Array.from({ length: entry.cachedStepOps }, (_, b) => (
                      <span
                        key={b}
                        className={`h-2.5 w-2.5 rounded-[2px] transition-all duration-300 ${
                          !entry.completed
                            ? 'bg-slate-800/80'
                            : entry.isPrefill
                              ? 'bg-slate-400'
                              : isActive
                                ? 'bg-amber-400'
                                : 'bg-cyan-400'
                        }`}
                      />
                    ))}
                  </div>
                  <span className="w-6 text-right tabular-nums text-slate-400">{entry.completed ? entry.cachedStepOps : '—'}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className={`rounded-lg border p-2.5 space-y-1.5 ${!state.useCache ? 'border-rose-500/60 bg-rose-950/20' : 'border-slate-800 bg-slate-900/40 opacity-85'}`}>
          <div className="flex items-center justify-between">
            <span className="font-sans text-[11px] font-semibold text-rose-300">Without Cache · O(n²)</span>
            <span className="text-rose-200">{state.uncachedOps} proj</span>
          </div>
          <div className="space-y-1">
            {state.workHistory.map((entry, idx) => {
              const isActive = !entry.isPrefill && activeDecodeIdx !== null && idx - 1 === activeDecodeIdx;
              return (
                <div key={`${entry.label}-${idx}`} className={`flex items-center gap-2 rounded px-1 py-0.5 ${isActive ? 'bg-rose-500/15 ring-1 ring-rose-400/50' : ''}`}>
                  <span className={`w-20 shrink-0 truncate ${entry.completed ? 'text-slate-300' : 'text-slate-600'}`}>{entry.label}</span>
                  <div className="flex flex-1 flex-wrap items-center gap-0.5">
                    {Array.from({ length: entry.uncachedStepOps }, (_, b) => (
                      <span
                        key={b}
                        className={`h-2.5 w-2.5 rounded-[2px] transition-all duration-300 ${
                          !entry.completed
                            ? 'bg-slate-800/80'
                            : entry.isPrefill
                              ? 'bg-slate-400'
                              : isActive
                                ? 'bg-rose-400'
                                : 'bg-rose-500/80'
                        }`}
                      />
                    ))}
                  </div>
                  <span className="w-6 text-right tabular-nums text-slate-400">{entry.completed ? entry.uncachedStepOps : '—'}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

export function KvCacheView() {
  const [scenarioId, setScenarioId] = useState(KV_SCENARIOS[0].id);
  const [useCache, setUseCache] = useState(true);
  const [stepIndex, setStepIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speedMs, setSpeedMs] = useState(DEFAULT_SPEED_MS);

  const scenario = KV_SCENARIOS.find((s) => s.id === scenarioId) ?? KV_SCENARIOS[0];
  const trace = useMemo(() => generateKvCacheTrace(scenario, useCache), [scenario, useCache]);
  const safeIdx = clampStepIndex(stepIndex, trace.steps.length);
  const step = trace.steps[safeIdx];
  const st = step.state;

  return (
    <div className="space-y-4">
      <ProblemBanner
        testId="kv-banner"
        title="KV Cache (Autoregressive Decoding Speedup)"
        realWorldUses="vLLM, Hugging Face TGI, TensorRT-LLM, llama.cpp"
        goal="Avoid recomputing Key and Value vectors for every previous token during text generation by caching them once and projecting only 1 new token per step."
        whenToUse="Always enable for autoregressive token streaming (turns O(n²) total K/V projection work into O(n)). Trade-off: uses extra GPU memory proportional to sequence length × layers."
        howToRead="Project 1 new token (q_new, k_new, v_new), append k_new & v_new into fixed-size K/V Cache slots, and compare the linear vs triangular staircase of work below."
        scenarios={KV_SCENARIOS}
        activeScenarioId={scenarioId}
        onSelectScenario={(id) => { setScenarioId(id); setStepIndex(0); setIsPlaying(false); }}
      />
      <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 space-y-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => setUseCache((v) => !v)} className={`rounded-md border px-3 py-1.5 font-medium transition ${useCache ? 'border-cyan-400/60 bg-cyan-600 text-white' : 'border-rose-500/50 bg-rose-950/60 text-rose-200'}`}>
              KV Cache: {useCache ? 'ON' : 'OFF'}
            </button>
            <span className="rounded-md bg-slate-800 px-2.5 py-1 font-mono text-slate-300">
              Memory: {st.cachedTokens.length}/{st.totalPlannedTokens} slots
            </span>
          </div>
          <span className="rounded-md bg-slate-800 px-2.5 py-1 font-mono text-indigo-300">
            This step: {st.stepOps} QKV proj
          </span>
        </div>

        <div data-testid="kv-slots" className="space-y-3">
          <IncomingTokenLane state={st} />
          <div className="grid gap-2.5 md:grid-cols-2">
            <CacheMatrix title="K Cache (Keys)" accent="text-violet-300" tintRgb="167,139,250" rows={st.kCache} pendingVec={st.activeK} state={st} />
            <CacheMatrix title="V Cache (Values)" accent="text-emerald-300" tintRgb="52,211,153" rows={st.vCache} pendingVec={st.activeV} state={st} />
          </div>
          <AttentionReadPanel state={st} />
          <WorkComparison state={st} />
        </div>
      </section>
      <PlaybackControls stepIndex={safeIdx} totalSteps={trace.steps.length} isPlaying={isPlaying} speedMs={speedMs} narration={step.description} onStepChange={setStepIndex} onPlayingChange={setIsPlaying} onSpeedChange={setSpeedMs} />
      <CodePanel template={KV_CACHE_CODE} activeLineId={activeKvCacheLine(st)} />
    </div>
  );
}
