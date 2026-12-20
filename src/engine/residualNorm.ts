import type { TraceResult, TraceStep } from './trace';

export type ResidualPhase = 'input' | 'norm' | 'sublayer' | 'add' | 'gradients';

export interface ResidualScenario {
  readonly id: string;
  readonly label: string;
  readonly summary: string;
  readonly x: readonly number[];
  readonly sublayer: readonly number[];
  readonly layers: number;
  readonly layerGain: number;
}

export interface ResidualNormSnapshot {
  readonly phase: ResidualPhase;
  readonly useResidual: boolean;
  readonly input: readonly number[];
  readonly mean: number;
  readonly std: number;
  readonly normalized: readonly number[];
  readonly sublayer: readonly number[];
  readonly output: readonly number[];
  readonly gradNorms: readonly number[];
  readonly plainGradNorms: readonly number[];
  readonly activeLayer: number | null;
}

export const EPS = 1e-5;

export const RESIDUAL_SCENARIOS: readonly ResidualScenario[] = [
  {
    id: 'deep-stack',
    label: '6-Layer Transformer Stack',
    summary: 'Shows how skip connections keep gradients near 1.0 while plain stacks vanish fast',
    x: [2.4, -1.2, 5.1, 0.7],
    sublayer: [0.3, 0.5, -0.4, 0.2],
    layers: 6,
    layerGain: 0.55,
  },
  {
    id: 'flat-activation',
    label: 'Near-Constant Vector',
    summary: 'High-offset activations normalized cleanly around mean=0, std=1 (safe against zero variance)',
    x: [10.2, 9.8, 10.5, 9.5],
    sublayer: [-0.2, 0.4, 0.1, -0.3],
    layers: 6,
    layerGain: 0.45,
  },
];

export function layerNorm(vec: readonly number[]): { values: number[]; mean: number; std: number } {
  if (vec.length === 0) return { values: [], mean: 0, std: 0 };
  const mean = vec.reduce((a, b) => a + b, 0) / vec.length;
  const variance = vec.reduce((a, b) => a + (b - mean) ** 2, 0) / vec.length;
  const std = Math.sqrt(variance);
  const denom = Math.sqrt(variance + EPS);
  const values = vec.map((v) => {
    const z = (v - mean) / denom;
    return z === 0 ? 0 : z;
  });
  return { values, mean, std };
}

function simulateGradNorms(layers: number, gain: number, useResidual: boolean): number[] {
  const grads: number[] = [];
  let g = 1.0;
  for (let l = 0; l < layers; l += 1) {
    grads.push(g);
    g = useResidual ? g * Math.min(1.0, 0.92 + gain * 0.08) : g * gain;
  }
  return grads;
}

function makeStep(index: number, description: string, state: ResidualNormSnapshot): TraceStep<ResidualNormSnapshot> {
  return {
    index,
    description,
    state: {
      ...state,
      input: [...state.input],
      normalized: [...state.normalized],
      sublayer: [...state.sublayer],
      output: [...state.output],
      gradNorms: [...state.gradNorms],
      plainGradNorms: [...state.plainGradNorms],
      activeLayer: state.activeLayer,
    },
  };
}

export function generateResidualNormTrace(scenario: ResidualScenario, useResidual: boolean): TraceResult<ResidualNormSnapshot> {
  const { values: normalized, mean, std } = layerNorm(scenario.x);
  const output = scenario.x.map((v, i) => (useResidual ? v + scenario.sublayer[i] : scenario.sublayer[i]));
  const plainGradNorms = simulateGradNorms(scenario.layers, scenario.layerGain, false);
  const skipGradNorms = simulateGradNorms(scenario.layers, scenario.layerGain, true);
  const gradNorms = useResidual ? skipGradNorms : plainGradNorms;
  const zero = scenario.x.map(() => 0);

  const base = { useResidual, input: scenario.x, mean, std, normalized, sublayer: scenario.sublayer, output, gradNorms, plainGradNorms, activeLayer: null };
  const steps: TraceStep<ResidualNormSnapshot>[] = [
    makeStep(0, `Raw input vector x loaded (${scenario.x.length} dims).`, { ...base, phase: 'input', normalized: zero, output: zero }),
    makeStep(1, `Compute vector mean: μ = ${mean.toFixed(2)}.`, { ...base, phase: 'norm', normalized: zero, output: zero }),
    makeStep(2, `Compute vector std dev: σ = ${std.toFixed(2)} (guarded with ε=1e-5).`, { ...base, phase: 'norm', normalized: zero, output: zero }),
    makeStep(3, `Normalize x_norm = (x - μ) / √(σ² + ε) → centered at μ=0.00, σ=1.00.`, { ...base, phase: 'norm', output: zero }),
    makeStep(4, `Compute sublayer delta (Attention / FFN output) from normalized vector.`, { ...base, phase: 'sublayer', output: zero }),
    makeStep(5, useResidual ? 'Residual Skip ON: output = x + delta preserves the identity highway.' : 'Residual Skip OFF: output = delta discards direct x pathway.', { ...base, phase: 'add' }),
  ];
  gradNorms.forEach((g, l) => {
    const partial = gradNorms.map((v, i) => (i <= l ? v : 0));
    const partialPlain = plainGradNorms.map((v, i) => (i <= l ? v : 0));
    const desc = useResidual
      ? `Backprop Layer L${l + 1}: gradient = ${g.toFixed(2)} (vs ${plainGradNorms[l].toFixed(3)} without skip).`
      : `Backprop Layer L${l + 1}: gradient shrinks to ${g.toFixed(3)} without skip connection!`;
    steps.push(makeStep(steps.length, desc, { ...base, phase: 'gradients', gradNorms: partial, plainGradNorms: partialPlain, activeLayer: l }));
  });

  return { algorithm: useResidual ? 'Residual + LayerNorm' : 'Plain Stack (No Skip)', complexity: { time: 'O(d)', space: 'O(d)' }, steps };
}
