import type { TraceResult, TraceStep } from './trace';

export type FfnActivation = 'gelu' | 'relu';
export type FfnPhase = 'input' | 'expand' | 'activate' | 'project';

export interface FfnScenario {
  readonly id: string;
  readonly label: string;
  readonly summary: string;
  readonly x: readonly number[];
  readonly w1: readonly (readonly number[])[];
  readonly b1: readonly number[];
  readonly w2: readonly (readonly number[])[];
  readonly b2: readonly number[];
}

export interface FfnSnapshot {
  readonly activation: FfnActivation;
  readonly phase: FfnPhase;
  readonly input: readonly number[];
  readonly hiddenPre: readonly number[];
  readonly hiddenAct: readonly number[];
  readonly output: readonly number[];
  readonly suppressedCount: number;
}

export const FFN_SCENARIOS: readonly FfnScenario[] = [
  {
    id: 'token-mlp',
    label: 'Token Feature Expansion',
    summary: 'Tiny d=2 token vector expanded to 4d=8 hidden neurons, gated, then projected back to d=2',
    x: [0.8, -0.5],
    w1: [
      [1.2, -0.6], [-0.9, 0.7], [0.5, 1.1], [1.4, 0.4],
      [-0.6, -1.2], [0.3, -1.4], [-1.1, 0.9], [0.9, 0.8],
    ],
    b1: [0.1, -0.2, 0.0, -0.1, 0.05, -0.1, 0.2, -0.3],
    w2: [
      [0.4, -0.3, 0.2, 0.5, -0.2, 0.3, -0.4, 0.3],
      [-0.2, 0.4, 0.5, -0.1, 0.3, -0.3, 0.2, 0.4],
    ],
    b2: [0.05, -0.05],
  },
  {
    id: 'fact-recall',
    label: 'Sparse Concept Gate',
    summary: 'Mixed positive/negative activations showing how ReLU creates sparse zeroed neurons',
    x: [-0.7, 0.9],
    w1: [
      [1.1, 0.5], [-0.8, 1.2], [0.9, -0.4], [-1.2, -0.3],
      [0.4, 1.0], [1.3, -0.8], [-0.5, 0.6], [0.2, -1.1],
    ],
    b1: [-0.1, 0.1, 0.2, -0.1, 0.0, -0.2, 0.1, 0.0],
    w2: [
      [0.3, 0.4, -0.2, 0.2, 0.5, -0.3, 0.1, 0.2],
      [0.2, -0.2, 0.4, -0.3, 0.3, 0.4, 0.3, -0.2],
    ],
    b2: [0.0, 0.1],
  },
];

export const relu = (z: number): number => (z > 0 ? z : 0);

export function gelu(z: number): number {
  const c = Math.sqrt(2 / Math.PI);
  const res = 0.5 * z * (1 + Math.tanh(c * (z + 0.044715 * z * z * z)));
  return res === 0 ? 0 : res;
}

const matVec = (w: readonly (readonly number[])[], x: readonly number[], b: readonly number[]): number[] =>
  w.map((row, i) => row.reduce((sum, weight, j) => sum + weight * x[j], b[i]));

function makeStep(index: number, description: string, state: FfnSnapshot): TraceStep<FfnSnapshot> {
  return {
    index,
    description,
    state: {
      activation: state.activation,
      phase: state.phase,
      input: [...state.input],
      hiddenPre: [...state.hiddenPre],
      hiddenAct: [...state.hiddenAct],
      output: [...state.output],
      suppressedCount: state.suppressedCount,
    },
  };
}

export function generateFfnTrace(scenario: FfnScenario, activation: FfnActivation): TraceResult<FfnSnapshot> {
  const hiddenPre = matVec(scenario.w1, scenario.x, scenario.b1);
  const actFn = activation === 'relu' ? relu : gelu;
  const hiddenAct = hiddenPre.map(actFn);
  const output = matVec(scenario.w2, hiddenAct, scenario.b2);
  const suppressedCount = activation === 'relu'
    ? hiddenPre.filter((v) => v <= 0).length
    : hiddenPre.filter((v, i) => v < 0 && Math.abs(hiddenAct[i]) < Math.abs(v) * 0.5).length;

  const zeroHidden = hiddenPre.map(() => 0);
  const zeroOut = output.map(() => 0);
  const actLabel = activation === 'relu' ? 'ReLU' : 'GELU';
  const note = activation === 'relu'
    ? `Applied ReLU: ${suppressedCount}/${hiddenPre.length} negative neurons zeroed out.`
    : `Applied GELU: smooth gating dampened ${suppressedCount}/${hiddenPre.length} negative neurons while keeping small curvature.`;

  const steps: TraceStep<FfnSnapshot>[] = [
    makeStep(0, `Input token vector x (dim d = ${scenario.x.length}).`, { activation, phase: 'input', input: scenario.x, hiddenPre: zeroHidden, hiddenAct: zeroHidden, output: zeroOut, suppressedCount: 0 }),
    makeStep(1, `Expand via W1 @ x + b1 from d=${scenario.x.length} → 4d=${hiddenPre.length} neurons.`, { activation, phase: 'expand', input: scenario.x, hiddenPre, hiddenAct: zeroHidden, output: zeroOut, suppressedCount: 0 }),
    makeStep(2, note, { activation, phase: 'activate', input: scenario.x, hiddenPre, hiddenAct, output: zeroOut, suppressedCount }),
    makeStep(3, `Project back via W2 @ h + b2 from 4d=${hiddenPre.length} → d=${output.length}.`, { activation, phase: 'project', input: scenario.x, hiddenPre, hiddenAct, output, suppressedCount }),
  ];
  return { algorithm: `FFN / MLP (${actLabel})`, complexity: { time: 'O(d²)', space: 'O(4d)' }, steps };
}
