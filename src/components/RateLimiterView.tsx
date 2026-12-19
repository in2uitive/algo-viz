import { useState } from 'react';
import { RATE_LIMITER_CODE, activeRateLimiterLine } from '../engine/pseudocode';
import {
  RATE_LIMITER_SCENARIOS,
  generateAdvanceTimeTrace, generateRateLimiterScenarioTrace, generateSendRequestTrace,
  type RateLimiterMode, type RateLimiterSnapshot,
} from '../engine/rateLimiter';
import { DEFAULT_SPEED_MS, clampStepIndex, type TraceResult } from '../engine/trace';
import { CodePanel } from './CodePanel';
import { PlaybackControls } from './PlaybackControls';
import { ProblemBanner } from './ProblemBanner';

function RateLimiterGauge({ state }: { state: RateLimiterSnapshot }) {
  const slots = Array.from({ length: state.capacity }, (_, i) => i < state.tokens);
  const windowStart = state.now - state.windowSec;
  return (
    <div data-testid="rate-limiter-gauge" className="grid gap-3 md:grid-cols-[260px_1fr] text-xs">
      <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-sky-300">{state.mode === 'token-bucket' ? `Token Bucket (${state.tokens}/${state.capacity})` : `Sliding Window (${state.windowLog.length}/${state.limit})`}</span>
          <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-slate-300">t = {state.now}s</span>
        </div>
        {state.mode === 'token-bucket' ? (
          <div className="space-y-1.5">
            <div className="flex gap-2">
              {slots.map((filled, idx) => (
                <div key={idx} className={`flex h-10 flex-1 items-center justify-center rounded-lg border font-mono font-bold transition sm:h-12 ${filled ? 'border-emerald-400/70 bg-emerald-500/25 text-emerald-200' : 'border-slate-800 bg-slate-900 text-slate-600'}`}>
                  {filled ? '●' : '○'}
                </div>
              ))}
            </div>
            <p className="text-[11px] text-slate-400 font-mono">Refill: +{state.refillRate} token / sec (cap {state.capacity})</p>
          </div>
        ) : (
          <div className="space-y-1.5">
            <div className="rounded-lg border border-indigo-500/30 bg-indigo-950/30 p-2 font-mono text-[11px] text-indigo-200">
              Active window: ({windowStart}s, {state.now}s]
            </div>
            <div className="flex flex-wrap gap-1.5 font-mono text-[11px]">
              {state.windowLog.length === 0 ? <span className="text-slate-500">[ empty log ]</span> : state.windowLog.map((ts, i) => (
                <span key={`${ts}-${i}`} className="rounded border border-emerald-500/40 bg-emerald-950/50 px-2 py-0.5 text-emerald-200">t={ts}s</span>
              ))}
            </div>
          </div>
        )}
      </div>
      <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-slate-200">Request Decision Timeline</span>
          <span data-testid="decision-summary" className="font-mono text-[11px] text-slate-300">
            <span className="text-emerald-300">200 ALLOW: {state.allowedCount}</span> · <span className="text-rose-300">429 THROTTLE: {state.throttledCount}</span>
          </span>
        </div>
        {state.history.length === 0 ? <p className="font-mono text-[11px] text-slate-500">No requests sent yet.</p> : (
          <div className="flex flex-wrap gap-1.5 font-mono text-[11px]">
            {state.history.map((req) => (
              <span key={req.id} className={`rounded-md border px-2 py-1 ${req.status === 200 ? 'border-emerald-500/50 bg-emerald-950/40 text-emerald-200' : 'border-rose-500/50 bg-rose-950/40 text-rose-200'}`}>
                #{req.id} {req.label} · {req.status === 200 ? '200 ALLOW' : '429 THROTTLE'}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function RateLimiterView() {
  const initSc = RATE_LIMITER_SCENARIOS[0];
  const [mode, setMode] = useState<RateLimiterMode>('token-bucket');
  const [scenarioId, setScenarioId] = useState(initSc.id);
  const [trace, setTrace] = useState<TraceResult<RateLimiterSnapshot>>(() => generateRateLimiterScenarioTrace('token-bucket', initSc));
  const [stepIndex, setStepIndex] = useState(trace.steps.length - 1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speedMs, setSpeedMs] = useState(DEFAULT_SPEED_MS);
  const safeIdx = clampStepIndex(stepIndex, trace.steps.length);
  const step = trace.steps[safeIdx];
  const latest = trace.steps[trace.steps.length - 1].state;

  const runTrace = (next: TraceResult<RateLimiterSnapshot>) => { setTrace(next); setStepIndex(next.steps.length - 1); setIsPlaying(false); };
  const switchMode = (nextMode: RateLimiterMode) => {
    const sc = RATE_LIMITER_SCENARIOS.find((s) => s.id === scenarioId) ?? initSc;
    setMode(nextMode);
    runTrace(generateRateLimiterScenarioTrace(nextMode, sc));
  };
  const selectScenario = (id: string) => {
    const sc = RATE_LIMITER_SCENARIOS.find((s) => s.id === id) ?? initSc;
    setScenarioId(sc.id);
    runTrace(generateRateLimiterScenarioTrace(mode, sc));
  };

  return (
    <div className="space-y-4">
      <ProblemBanner
        testId="rate-limiter-banner"
        title="API Rate Limiter (Token Bucket vs Sliding Window Log)"
        realWorldUses="Cloudflare WAF, Stripe API, AWS API Gateway, Nginx limit_req"
        goal="Protect backend services from traffic spikes by allowing burst-tolerant token consumption or enforcing strict per-window request quotas."
        whenToUse="Use Token Bucket when short API bursts are acceptable up to a cap with O(1) state; use Sliding Window Log when strict quota accuracy without boundary double-bursting matters."
        howToRead="Emerald = 200 ALLOW (token spent or timestamp logged), rose = 429 THROTTLE (0 tokens spent, never logged); use Send Request and +1s Tick to test bursts and recovery."
        scenarios={RATE_LIMITER_SCENARIOS}
        activeScenarioId={scenarioId}
        onSelectScenario={selectScenario}
      />
      <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 space-y-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex gap-1.5 rounded-lg border border-slate-800 bg-slate-950 p-1">
            {([['token-bucket', 'Token Bucket'], ['sliding-window', 'Sliding Window Log']] as const).map(([m, label]) => (
              <button key={m} type="button" onClick={() => switchMode(m)} className={`rounded-md px-3 py-1 font-medium transition ${mode === m ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:text-white'}`}>{label}</button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => runTrace(generateSendRequestTrace(latest))} className="rounded-md bg-emerald-600 px-3 py-1.5 font-medium text-white hover:bg-emerald-500">Send Request</button>
            <button type="button" onClick={() => runTrace(generateAdvanceTimeTrace(latest, 1))} className="rounded-md border border-sky-500/40 bg-sky-950/40 px-3 py-1.5 font-medium text-sky-200 hover:bg-sky-900/50">+1s Tick</button>
          </div>
        </div>
        <RateLimiterGauge state={step.state} />
      </section>
      <PlaybackControls stepIndex={safeIdx} totalSteps={trace.steps.length} isPlaying={isPlaying} speedMs={speedMs} narration={step.description} onStepChange={setStepIndex} onPlayingChange={setIsPlaying} onSpeedChange={setSpeedMs} />
      <CodePanel template={RATE_LIMITER_CODE[mode]} activeLineId={activeRateLimiterLine(step.state)} />
    </div>
  );
}
