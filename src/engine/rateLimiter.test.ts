import { describe, expect, it } from 'vitest';
import {
  RATE_LIMITER_SCENARIOS,
  createRateLimiterState,
  generateAdvanceTimeTrace,
  generateRateLimiterScenarioTrace,
  generateSendRequestTrace,
} from './rateLimiter';

describe('Rate Limiter invariants', () => {
  it('enforces Token Bucket refill cap and 1-token deduction with immutable snapshots', () => {
    const init = createRateLimiterState('token-bucket', { capacity: 3, refillRate: 1 });
    const r1 = generateSendRequestTrace(init).steps.at(-1)!.state;
    expect(r1.tokens).toBe(2);
    expect(r1.lastDecision).toBe(200);
    expect(init.tokens).toBe(3);

    const r2 = generateSendRequestTrace(r1).steps.at(-1)!.state;
    const r3 = generateSendRequestTrace(r2).steps.at(-1)!.state;
    expect(r3.tokens).toBe(0);
    expect(r3.allowedCount).toBe(3);

    const refilled = generateAdvanceTimeTrace(r3, 5).steps.at(-1)!.state;
    expect(refilled.tokens).toBe(3);
    expect(refilled.now).toBe(5);
  });

  it('prunes Sliding Window Log timestamps <= now - windowSec before checking count < limit', () => {
    const init = createRateLimiterState('sliding-window', { windowSec: 4, limit: 2 });
    const s1 = generateSendRequestTrace(init).steps.at(-1)!.state;
    const s2 = generateSendRequestTrace(s1).steps.at(-1)!.state;
    expect(s2.windowLog).toEqual([0, 0]);
    expect(s2.allowedCount).toBe(2);

    const at4 = generateAdvanceTimeTrace(s2, 4).steps.at(-1)!.state;
    expect(at4.windowLog).toEqual([]);
    expect(at4.prunedCount).toBe(2);

    const s3 = generateSendRequestTrace(at4).steps.at(-1)!.state;
    expect(s3.lastDecision).toBe(200);
    expect(s3.windowLog).toEqual([4]);
  });
});

describe('Rate Limiter edge cases', () => {
  it('ensures 429 throttled requests consume 0 tokens and are never logged in Sliding Window, and handles 0s bursts', () => {
    const tb = createRateLimiterState('token-bucket', { capacity: 1, refillRate: 1 });
    const afterAllow = generateSendRequestTrace(tb).steps.at(-1)!.state;
    expect(afterAllow.tokens).toBe(0);

    const afterThrottle = generateSendRequestTrace(afterAllow).steps.at(-1)!.state;
    expect(afterThrottle.lastDecision).toBe(429);
    expect(afterThrottle.tokens).toBe(0);
    expect(afterThrottle.throttledCount).toBe(1);

    const sw = createRateLimiterState('sliding-window', { windowSec: 4, limit: 1 });
    const swAllow = generateSendRequestTrace(sw).steps.at(-1)!.state;
    const swThrottle = generateSendRequestTrace(swAllow).steps.at(-1)!.state;
    expect(swThrottle.lastDecision).toBe(429);
    expect(swThrottle.windowLog).toEqual([0]);
    expect(swThrottle.throttledCount).toBe(1);

    const burstTrace = generateRateLimiterScenarioTrace('sliding-window', RATE_LIMITER_SCENARIOS[1]);
    expect(burstTrace.steps.some((st) => st.state.lastDecision === 429)).toBe(true);
    expect(burstTrace.steps[0].state.history).not.toBe(burstTrace.steps.at(-1)!.state.history);
  });
});
