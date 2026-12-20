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
  readonly activeNeuron: number | null;
  readonly activeOutput: number | null;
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
      activeNeuron: state.activeNeuron,
      activeOutput: state.activeOutput,
    },
  };
}

export function generateFfnTrace(scenario: FfnScenario, activation: FfnActivation): TraceResult<FfnSnapshot> {
  const hiddenPre = matVec(scenario.w1, scenario.x, scenario.b1);
  const actFn = activation === 'relu' ? relu : gelu;
  const hiddenAct = hiddenPre.map(actFn);
  const output = matVec(scenario.w2, hiddenAct, scenario.b2);
  const isSuppressed = (v: number, a: number) =>
    activation === 'relu' ? v <= 0 : v < 0 && Math.abs(a) < Math.abs(v) * 0.5;
  const suppressedCount = hiddenPre.filter((v, i) => isSuppressed(v, hiddenAct[i])).length;

  const zeroHidden = hiddenPre.map(() => 0);
  const zeroOut = output.map(() => 0);
  const actLabel = activation === 'relu' ? 'ReLU' : 'GELU';
  const steps: TraceStep<FfnSnapshot>[] = [
    makeStep(0, `Input token vector x (dim d = ${scenario.x.length}).`, { activation, phase: 'input', input: scenario.x, hiddenPre: zeroHidden, hiddenAct: zeroHidden, output: zeroOut, suppressedCount: 0, activeNeuron: null, activeOutput: null }),
  ];

  hiddenPre.forEach((val, h) => {
    const partial = hiddenPre.map((v, i) => (i <= h ? v : 0));
    steps.push(makeStep(steps.length, `Expand h${h} = dot(W1[${h}], x) + b1[${h}] = ${val.toFixed(2)}.`, { activation, phase: 'expand', input: scenario.x, hiddenPre: partial, hiddenAct: zeroHidden, output: zeroOut, suppressedCount: 0, activeNeuron: h, activeOutput: null }));
  });
  hiddenAct.forEach((val, h) => {
    const partial = hiddenAct.map((v, i) => (i <= h ? v : hiddenPre[i]));
    const countSoFar = hiddenPre.slice(0, h + 1).filter((v, i) => isSuppressed(v, hiddenAct[i])).length;
    steps.push(makeStep(steps.length, `${actLabel}(h${h}=${hiddenPre[h].toFixed(2)}) → ${val.toFixed(2)}${isSuppressed(hiddenPre[h], val) ? (activation === 'relu' ? ' (zeroed)' : ' (dampened)') : ''}.`, { activation, phase: 'activate', input: scenario.x, hiddenPre, hiddenAct: partial, output: zeroOut, suppressedCount: countSoFar, activeNeuron: h, activeOutput: null }));
  });
  output.forEach((val, o) => {
    const partial = output.map((v, i) => (i <= o ? v : 0));
    steps.push(makeStep(steps.length, `Project y[${o}] = dot(W2[${o}], h) + b2[${o}] = ${val.toFixed(2)}.`, { activation, phase: 'project', input: scenario.x, hiddenPre, hiddenAct, output: partial, suppressedCount, activeNeuron: null, activeOutput: o }));
  });

  return { algorithm: `FFN / MLP (${actLabel})`, complexity: { time: 'O(d²)', space: 'O(4d)' }, steps };
}
