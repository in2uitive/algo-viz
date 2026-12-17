export interface TraceStep<T> {
  readonly index: number;
  readonly state: T;
  readonly description: string;
}

export interface TraceResult<T> {
  readonly algorithm: string;
  readonly complexity: { readonly time: string; readonly space: string };
  readonly steps: readonly TraceStep<T>[];
}

export const DEFAULT_SPEED_MS = 900;

export const SPEED_OPTIONS = [
  { label: '0.25x', ms: 2400 },
  { label: '0.5x', ms: 1600 },
  { label: '1x', ms: 900 },
  { label: '2x', ms: 450 },
  { label: '4x', ms: 180 },
] as const;

export const clampStepIndex = (index: number, total: number): number =>
  total <= 0 ? 0 : Math.max(0, Math.min(index, total - 1));
