import type { TraceResult, TraceStep } from './trace';

export type BatchingMode = 'static' | 'continuous';
export type ServingPhase = 'free' | 'admit' | 'decode' | 'done';

export interface LlmRequest { readonly id: string; readonly tokens: number; readonly arrival: number } // listed in arrival order
export interface ServingScenario { readonly id: string; readonly label: string; readonly summary: string; readonly requests: readonly LlmRequest[] }
export interface ServingTick { readonly slots: readonly (string | null)[]; readonly waiting: readonly string[] }
export interface ServingSnapshot { readonly phase: ServingPhase; readonly ticks: readonly ServingTick[] } // the last entry is the current tick
// busy: share of slot-ticks that produced a token. wait: average ticks from arrival to first joining a batch.
export interface ServingRun extends TraceResult<ServingSnapshot> { readonly totals: { readonly ticks: number; readonly busy: number; readonly wait: number } }

const toRequests = (...pairs: readonly [tokens: number, arrival: number][]): readonly LlmRequest[] => pairs.map(([tokens, arrival], i) => ({ id: 'ABCDEF'[i], tokens, arrival }));

export const SERVING_SCENARIOS: readonly ServingScenario[] = [
  { id: 'mixed', label: 'Mixed Lengths', summary: 'One long answer shares the batch with short ones', requests: toRequests([2, 0], [8, 0], [3, 0], [4, 0], [2, 0], [3, 0]) },
  { id: 'late', label: 'Late Arrivals', summary: 'Short requests arrive while a long answer is still running', requests: toRequests([6, 0], [2, 1], [3, 1], [2, 2], [4, 3]) },
  { id: 'same', label: 'Same Length', summary: 'Every answer is 4 tokens long and they all arrive together', requests: toRequests([4, 0], [4, 0], [4, 0], [4, 0], [4, 0], [4, 0]) },
];

export function generateServingTrace(requests: readonly LlmRequest[], mode: BatchingMode, slotCount: number): ServingRun {
  const steps: TraceStep<ServingSnapshot>[] = [];
  const left = new Map(requests.map((r) => [r.id, r.tokens]));
  const startedAt = new Map<string, number>();
  let slots: ServingTick['slots'] = Array<null>(Math.max(2, Math.min(4, Math.floor(slotCount)))).fill(null);
  let past: readonly ServingTick[] = [];

  const queue = () => requests.filter((r) => r.arrival <= past.length && !startedAt.has(r.id)).map((r) => r.id);
  const push = (phase: ServingPhase, description: string, ticks: readonly ServingTick[] = [...past, { slots, waiting: queue() }]) => {
    steps.push({ index: steps.length, description, state: { phase, ticks } });
    return ticks;
  };

  while ([...left.values()].some((n) => n > 0)) {
    const finished = slots.filter((id) => id !== null && left.get(id)! <= 0);
    if (finished.length > 0) {
      slots = slots.map((id) => (finished.includes(id) ? null : id));
      const locked = mode === 'static' && slots.some((id) => id !== null);
      push('free', `Finished: ${finished.join(', ')}. ${locked ? 'Nobody may join until the whole batch is done.' : 'Free slots can be refilled.'}`);
    }

    const free = slots.filter((id) => id === null).length;
    const joining = mode === 'continuous' || free === slots.length ? queue().slice(0, free) : [];
    if (joining.length > 0) {
      for (const id of joining) startedAt.set(id, past.length);
      const next = joining.values();
      slots = slots.map((id) => id ?? next.next().value ?? null);
      push('admit', `${mode === 'static' ? 'New batch' : 'Joining the batch'}: ${joining.join(', ')}.`);
    }

    const running = slots.filter((id) => id !== null);
    for (const id of running) left.set(id, left.get(id)! - 1);
    const wasted = slots.length - running.length;
    const waiting = queue();
    past = push('decode', `Tick ${past.length + 1}: ${running.length > 0 ? `+1 token for ${running.join(', ')}` : 'nothing to run yet'}.${wasted > 0 && waiting.length > 0 ? ` Wasted slots: ${wasted}. Still waiting: ${waiting.join(', ')}.` : ''}`);
  }
  push('done', requests.length > 0 ? `All ${requests.length} requests finished in ${past.length} ticks.` : 'No requests, so every slot stays idle.', past);
  const sum = (ns: readonly number[]) => ns.reduce((a, b) => a + b, 0);
  const totals = {
    ticks: past.length,
    busy: sum(requests.map((r) => r.tokens)) / (past.length * slots.length || 1),
    wait: sum(requests.map((r) => startedAt.get(r.id)! - r.arrival)) / (requests.length || 1),
  };
  return { algorithm: 'LLM Serving', complexity: { time: 'O(ticks · slots)', space: 'O(ticks · slots)' }, steps, totals };
}
