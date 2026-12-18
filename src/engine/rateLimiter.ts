import type { TraceResult, TraceStep } from './trace';

export type RateLimiterMode = 'token-bucket' | 'sliding-window';
export type RateLimiterPhase = 'init' | 'refill' | 'prune' | 'allow' | 'throttle' | 'tick';

export interface RequestDecision { readonly id: number; readonly timestamp: number; readonly status: 200 | 429; readonly label: string }

export interface RateLimiterSnapshot {
  readonly mode: RateLimiterMode;
  readonly now: number;
  readonly capacity: number;
  readonly refillRate: number;
  readonly tokens: number;
  readonly windowSec: number;
  readonly limit: number;
  readonly windowLog: readonly number[];
  readonly prunedCount: number;
  readonly history: readonly RequestDecision[];
  readonly allowedCount: number;
  readonly throttledCount: number;
  readonly lastDecision: 200 | 429 | null;
  readonly phase: RateLimiterPhase;
}

export interface RateLimiterConfig { readonly capacity?: number; readonly refillRate?: number; readonly windowSec?: number; readonly limit?: number }

export interface RateLimiterScenario {
  readonly id: string;
  readonly label: string;
  readonly summary: string;
  readonly events: readonly ({ readonly type: 'req' } | { readonly type: 'tick'; readonly seconds: number })[];
}

export const RATE_LIMITER_SCENARIOS: readonly RateLimiterScenario[] = [
  {
    id: 'steady',
    label: 'Steady Traffic',
    summary: '1 request per second — stays smoothly inside quota (all 200 ALLOW)',
    events: [{ type: 'req' }, { type: 'tick', seconds: 1 }, { type: 'req' }, { type: 'tick', seconds: 1 }, { type: 'req' }, { type: 'tick', seconds: 1 }, { type: 'req' }],
  },
  {
    id: 'burst',
    label: 'Burst Spike',
    summary: '5 rapid requests at t=0s trigger 429 THROTTLE; +2s refills Token Bucket while 4s Sliding Window stays full',
    events: [{ type: 'req' }, { type: 'req' }, { type: 'req' }, { type: 'req' }, { type: 'req' }, { type: 'tick', seconds: 2 }, { type: 'req' }],
  },
];

export function createRateLimiterState(mode: RateLimiterMode, cfg?: RateLimiterConfig): RateLimiterSnapshot {
  const capacity = Math.max(1, Math.min(8, Math.floor(cfg?.capacity ?? 4)));
  const refillRate = Math.max(1, Math.min(4, Math.floor(cfg?.refillRate ?? 1)));
  const windowSec = Math.max(2, Math.min(10, Math.floor(cfg?.windowSec ?? 4)));
  const limit = Math.max(1, Math.min(8, Math.floor(cfg?.limit ?? 3)));
  return { mode, now: 0, capacity, refillRate, tokens: capacity, windowSec, limit, windowLog: [], prunedCount: 0, history: [], allowedCount: 0, throttledCount: 0, lastDecision: null, phase: 'init' };
}

function makeStep(index: number, state: RateLimiterSnapshot, description: string): TraceStep<RateLimiterSnapshot> {
  return { index, description, state: { ...state, windowLog: [...state.windowLog], history: state.history.map((h) => ({ ...h })) } };
}

const wrapRl = (mode: RateLimiterMode, steps: readonly TraceStep<RateLimiterSnapshot>[]): TraceResult<RateLimiterSnapshot> => ({
  algorithm: mode === 'token-bucket' ? 'Rate Limiter (Token Bucket)' : 'Rate Limiter (Sliding Window Log)',
  complexity: { time: mode === 'token-bucket' ? 'O(1)' : 'O(k) prune', space: mode === 'token-bucket' ? 'O(1)' : 'O(limit)' },
  steps,
});

export function generateSendRequestTrace(current: RateLimiterSnapshot): TraceResult<RateLimiterSnapshot> {
  const reqId = current.history.length + 1;
  if (current.mode === 'token-bucket') {
    if (current.tokens >= 1) {
      const nextTokens = current.tokens - 1;
      const entry: RequestDecision = { id: reqId, timestamp: current.now, status: 200, label: `t=${current.now}s` };
      return wrapRl(current.mode, [makeStep(0, { ...current, tokens: nextTokens, history: [...current.history, entry], allowedCount: current.allowedCount + 1, lastDecision: 200, prunedCount: 0, phase: 'allow' }, `t=${current.now}s: 200 ALLOW — consumed 1 token (${nextTokens}/${current.capacity} remaining).`)]);
    }
    const entry: RequestDecision = { id: reqId, timestamp: current.now, status: 429, label: `t=${current.now}s` };
    return wrapRl(current.mode, [makeStep(0, { ...current, history: [...current.history, entry], throttledCount: current.throttledCount + 1, lastDecision: 429, prunedCount: 0, phase: 'throttle' }, `t=${current.now}s: 429 THROTTLE — bucket empty (0/${current.capacity} tokens, 0 consumed).`)]);
  }
  const cutoff = current.now - current.windowSec;
  const kept = current.windowLog.filter((ts) => ts > cutoff);
  const pruned = current.windowLog.length - kept.length;
  const s0 = makeStep(0, { ...current, windowLog: kept, prunedCount: pruned, phase: 'prune' }, `t=${current.now}s: Pruned ${pruned} expired timestamp(s) <= ${cutoff}s → ${kept.length}/${current.limit} active in window.`);
  if (kept.length < current.limit) {
    const nextLog = [...kept, current.now];
    const entry: RequestDecision = { id: reqId, timestamp: current.now, status: 200, label: `t=${current.now}s` };
    return wrapRl(current.mode, [s0, makeStep(1, { ...current, windowLog: nextLog, prunedCount: pruned, history: [...current.history, entry], allowedCount: current.allowedCount + 1, lastDecision: 200, phase: 'allow' }, `t=${current.now}s: 200 ALLOW — logged timestamp (${nextLog.length}/${current.limit} in last ${current.windowSec}s).`)]);
  }
  const entry: RequestDecision = { id: reqId, timestamp: current.now, status: 429, label: `t=${current.now}s` };
  return wrapRl(current.mode, [s0, makeStep(1, { ...current, windowLog: kept, prunedCount: pruned, history: [...current.history, entry], throttledCount: current.throttledCount + 1, lastDecision: 429, phase: 'throttle' }, `t=${current.now}s: 429 THROTTLE — window full (${kept.length}/${current.limit}); request not logged.`)]);
}

export function generateAdvanceTimeTrace(current: RateLimiterSnapshot, rawSeconds = 1): TraceResult<RateLimiterSnapshot> {
  const dt = Math.max(0, Math.floor(rawSeconds));
  const nextNow = current.now + dt;
  if (current.mode === 'token-bucket') {
    const nextTokens = Math.min(current.capacity, current.tokens + dt * current.refillRate);
    return wrapRl(current.mode, [makeStep(0, { ...current, now: nextNow, tokens: nextTokens, prunedCount: 0, lastDecision: null, phase: 'refill' }, `t=${nextNow}s (+${dt}s): Refilled bucket to ${nextTokens}/${current.capacity} tokens (rate ${current.refillRate}/s, capped at ${current.capacity}).`)]);
  }
  const cutoff = nextNow - current.windowSec;
  const kept = current.windowLog.filter((ts) => ts > cutoff);
  const pruned = current.windowLog.length - kept.length;
  return wrapRl(current.mode, [makeStep(0, { ...current, now: nextNow, windowLog: kept, prunedCount: pruned, lastDecision: null, phase: 'tick' }, `t=${nextNow}s (+${dt}s): Window slid to (${cutoff}s, ${nextNow}s], pruned ${pruned} expired log(s) → ${kept.length}/${current.limit} active.`)]);
}

export function generateRateLimiterScenarioTrace(mode: RateLimiterMode, scenario: RateLimiterScenario): TraceResult<RateLimiterSnapshot> {
  let state = createRateLimiterState(mode);
  const steps: TraceStep<RateLimiterSnapshot>[] = [makeStep(0, state, mode === 'token-bucket' ? `Initialized Token Bucket: ${state.tokens}/${state.capacity} tokens, refill +${state.refillRate}/s.` : `Initialized Sliding Window Log: limit ${state.limit} req / ${state.windowSec}s window.`)];
  for (const ev of scenario.events) {
    const sub = ev.type === 'req' ? generateSendRequestTrace(state) : generateAdvanceTimeTrace(state, ev.seconds);
    const last = sub.steps[sub.steps.length - 1];
    state = last.state;
    steps.push(makeStep(steps.length, state, last.description));
  }
  return wrapRl(mode, steps);
}
