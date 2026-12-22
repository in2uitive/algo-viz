import { describe, expect, it } from 'vitest';
import { LLM_SERVING_CODE } from './pseudocode';
import { SERVING_SCENARIOS, generateServingTrace, type LlmRequest } from './llmServing';

// Nothing has arrived for ticks 2 to 4, so the engine also has to sit out an idle gap.
const gap: readonly LlmRequest[] = [{ id: 'A', tokens: 2, arrival: 0 }, { id: 'B', tokens: 1, arrival: 5 }];
const everyRun = () => [...SERVING_SCENARIOS.map((s) => s.requests), gap].flatMap((requests) => (['static', 'continuous'] as const).flatMap((mode) => [2, 3, 4].map((slots) => (
  { requests, mode, ticks: generateServingTrace(requests, mode, slots).steps.at(-1)!.state.ticks }
))));

describe('LLM Serving invariants', () => {
  it('gives every request exactly its tokens, back to back in one slot', () => {
    for (const { requests, ticks } of everyRun()) {
      for (const { id, tokens, arrival } of requests) {
        const cells = ticks.flatMap(({ slots }, tick) => slots.flatMap((held, slot) => (held === id ? [{ tick, slot }] : [])));
        expect(cells).toHaveLength(tokens);
        expect(new Set(cells.map((c) => c.slot)).size).toBe(1);
        expect(cells[0].tick).toBeGreaterThanOrEqual(arrival);
        expect(cells.at(-1)!.tick - cells[0].tick).toBe(tokens - 1);
      }
    }
  });

  it('starts a new static batch only after the whole previous batch finishes', () => {
    for (const { ticks } of everyRun().filter((r) => r.mode === 'static')) {
      ticks.slice(1).forEach(({ slots }, i) => {
        const before = ticks[i].slots.filter((id) => id !== null);
        const joined = slots.some((id) => id !== null && !before.includes(id));
        if (joined) expect(slots.filter((id) => id !== null && before.includes(id))).toEqual([]);
      });
    }
  });

  it('never leaves a slot empty in continuous mode while an arrived request waits', () => {
    for (const { requests, mode, ticks } of everyRun()) {
      ticks.forEach(({ slots, waiting }, tick) => {
        const started = new Set(ticks.slice(0, tick + 1).flatMap((t) => t.slots));
        expect(waiting).toEqual(requests.filter((r) => r.arrival <= tick && !started.has(r.id)).map((r) => r.id));
        if (mode === 'continuous' && waiting.length > 0) expect(slots).not.toContain(null);
      });
    }
  });

  it('narrates each phase, maps it to a code line and never changes an earlier snapshot', () => {
    const { steps } = generateServingTrace(SERVING_SCENARIOS[0].requests, 'static', 3);
    expect(steps[0].state).toEqual({ phase: 'admit', ticks: [{ slots: ['A', 'B', 'C'], waiting: ['D', 'E', 'F'] }] });
    const said = (mode: 'static' | 'continuous') => ['admit', 'free'].map((phase) => generateServingTrace(SERVING_SCENARIOS[0].requests, mode, 3).steps.find((s) => s.state.phase === phase)!.description);
    expect(said('static')).toEqual(['New batch: A, B, C.', 'Finished: A. Nobody may join until the whole batch is done.']);
    expect(said('continuous')).toEqual(['Joining the batch: A, B, C.', 'Finished: A. Free slots can be refilled.']);
    expect(steps.find((s) => s.state.phase === 'free')!.state.ticks.at(-1)).toEqual({ slots: [null, 'B', 'C'], waiting: ['D', 'E', 'F'] });
    expect(steps[4].description).toBe('Tick 3: +1 token for B, C. Wasted slots: 1. Still waiting: D, E, F.');
    expect(generateServingTrace(gap, 'static', 3).steps.some((s) => s.description === 'Tick 4: nothing to run yet.')).toBe(true);

    const codeLines = LLM_SERVING_CODE.lines.map((l) => l.id);
    for (const phase of new Set(steps.map((s) => s.state.phase))) expect(codeLines).toContain(phase);
    expect(steps.at(-1)!.state.phase).toBe('done');
  });
});

describe('LLM Serving edge cases', () => {
  const totals = (id: string, mode: 'static' | 'continuous', slots = 3) => generateServingTrace(SERVING_SCENARIOS.find((s) => s.id === id)!.requests, mode, slots).totals;

  it('finishes mixed and late requests sooner with continuous batching, and gains nothing on same-length ones', () => {
    expect([totals('mixed', 'static').ticks, totals('mixed', 'continuous').ticks]).toEqual([12, 8]);
    expect([totals('late', 'static').ticks, totals('late', 'continuous').ticks]).toEqual([13, 8]);
    expect(totals('same', 'static')).toEqual({ ticks: 8, busy: 1, wait: 2 });
    expect(totals('same', 'continuous')).toEqual({ ticks: 8, busy: 1, wait: 2 });

    // 22 tokens in 12 x 3 slots, and three requests that each wait 8 ticks.
    expect(totals('mixed', 'static').busy).toBeCloseTo(22 / 36);
    expect(totals('mixed', 'static').wait).toBe(4);
    expect(totals('late', 'continuous').wait).toBeCloseTo(0.4); // waits count from arrival, not from tick 0
  });

  it('gives one safe idle step when there are no requests, and never hangs on empty ones', () => {
    const { steps, totals: none } = generateServingTrace([], 'continuous', 3);
    expect(steps.map((s) => s.state)).toEqual([{ phase: 'done', ticks: [] }]);
    expect(steps[0].description).toMatch(/idle/);
    expect(none).toEqual({ ticks: 0, busy: 0, wait: 0 });

    const empty = ['A', 'B'].map((id) => ({ id, tokens: 0, arrival: 0 })); // zero-token requests must not hold their slots forever
    expect(generateServingTrace([...empty, { id: 'C', tokens: 1, arrival: 0 }], 'continuous', 2).steps.at(-1)!.state.phase).toBe('done');
  });

  it('keeps the slot count between 2 and 4', () => {
    const width = (slots: number) => generateServingTrace(SERVING_SCENARIOS[0].requests, 'static', slots).steps[0].state.ticks[0].slots.length;
    expect([-1, 1, 2, 3, 4, 5, 99].map(width)).toEqual([2, 2, 2, 3, 4, 4, 4]);
  });
});
