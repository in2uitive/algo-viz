import { useMemo, useState } from 'react';
import { generateKvCacheTrace, KV_SCENARIOS, type KvCacheSnapshot } from '../engine/kvCache';
import { activeKvCacheLine, KV_CACHE_CODE } from '../engine/pseudocode';
import { DEFAULT_SPEED_MS, clampStepIndex } from '../engine/trace';
import { CodePanel } from './CodePanel';
import { PlaybackControls } from './PlaybackControls';
import { ProblemBanner } from './ProblemBanner';

function KvSlotGrid({ state }: { state: KvCacheSnapshot }) {
  return (
    <div data-testid="kv-slots" className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-cyan-300">K / V Slot Grid ({state.cachedTokens.length} tokens)</span>
        <span data-testid="kv-savings" className="rounded border border-emerald-500/40 bg-emerald-950/60 px-2 py-0.5 font-mono text-[11px] text-emerald-200">
          {state.useCache
            ? `Cached: ${state.cachedOps} vs Uncached: ${state.uncachedOps} (${state.savedPercent}% saved)`
            : `Recomputed: ${state.uncachedOps} projections (${state.stepOps} this step)`}
        </span>
      </div>
      <div className="flex flex-wrap gap-1.5 font-mono text-xs">
        {state.cachedTokens.map((tok, i) => {
          const isNew = tok === state.activeToken && i === state.cachedTokens.length - 1;
          const cls = isNew
            ? 'border-amber-400 bg-amber-950/50 text-amber-100'
            : state.useCache
              ? 'border-cyan-500/40 bg-cyan-950/40 text-cyan-100'
              : 'border-rose-500/50 bg-rose-950/40 text-rose-100';
          return (
            <div key={`${tok}-${i}`} className={`rounded-lg border px-2.5 py-1.5 text-center ${cls}`}>
              <div className="font-semibold">{tok}</div>
              <div className="text-[9px] opacity-80">
                {isNew ? 'NEW K,V' : state.useCache ? 'CACHED' : 'RECOMPUTE'}
              </div>
            </div>
          );
        })}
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

  return (
    <div className="space-y-4">
      <ProblemBanner
        testId="kv-banner"
        title="KV Cache (Autoregressive Decoding Speedup)"
        realWorldUses="vLLM, Hugging Face TGI, TensorRT-LLM, llama.cpp"
        goal="Avoid recomputing Key and Value vectors for every previous token during text generation by caching them once and computing only 1 new token per step."
        whenToUse="Always enable for autoregressive token streaming (turns O(n²) total K/V projection work into O(n)). Trade-off: uses extra GPU memory proportional to sequence length × layers."
        howToRead="Cyan = cached K/V slot reused for free, amber = newly computed token, rose = wasted recomputation when KV Cache is OFF."
        scenarios={KV_SCENARIOS}
        activeScenarioId={scenarioId}
        onSelectScenario={(id) => { setScenarioId(id); setStepIndex(0); setIsPlaying(false); }}
      />
      <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 space-y-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <button type="button" onClick={() => setUseCache((v) => !v)} className={`rounded-md border px-3 py-1.5 font-medium transition ${useCache ? 'border-cyan-400/60 bg-cyan-600 text-white' : 'border-rose-500/50 bg-rose-950/60 text-rose-200'}`}>
            KV Cache: {useCache ? 'ON' : 'OFF'}
          </button>
          <span className="rounded-md bg-slate-800 px-2.5 py-1 font-mono text-indigo-300">
            This step: {step.state.stepOps} QKV proj
          </span>
        </div>
        <KvSlotGrid state={step.state} />
      </section>
      <PlaybackControls stepIndex={safeIdx} totalSteps={trace.steps.length} isPlaying={isPlaying} speedMs={speedMs} narration={step.description} onStepChange={setStepIndex} onPlayingChange={setIsPlaying} onSpeedChange={setSpeedMs} />
      <CodePanel template={KV_CACHE_CODE} activeLineId={activeKvCacheLine(step.state)} />
    </div>
  );
}
