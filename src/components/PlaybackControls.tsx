import { Pause, Play, RotateCcw, SkipBack, SkipForward } from 'lucide-react';
import { useEffect } from 'react';
import { SPEED_OPTIONS, clampStepIndex } from '../engine/trace';

interface PlaybackControlsProps {
  stepIndex: number;
  totalSteps: number;
  isPlaying: boolean;
  speedMs: number;
  narration: string;
  onStepChange: (nextIndex: number) => void;
  onPlayingChange: (playing: boolean) => void;
  onSpeedChange: (ms: number) => void;
}

const BTN = 'rounded-lg border border-slate-700 bg-slate-800 p-2.5 text-slate-200 hover:bg-slate-700 disabled:opacity-40 sm:p-2';

export function PlaybackControls(props: PlaybackControlsProps) {
  const { stepIndex, totalSteps, isPlaying, speedMs, narration, onStepChange, onPlayingChange, onSpeedChange } = props;
  const maxIndex = Math.max(0, totalSteps - 1);
  const atEnd = stepIndex >= maxIndex;

  useEffect(() => {
    if (!isPlaying) return undefined;
    if (atEnd) { onPlayingChange(false); return undefined; }
    const timer = window.setTimeout(() => onStepChange(clampStepIndex(stepIndex + 1, totalSteps)), speedMs);
    return () => window.clearTimeout(timer);
  }, [isPlaying, atEnd, stepIndex, totalSteps, speedMs, onStepChange, onPlayingChange]);

  const jump = (next: number) => { onPlayingChange(false); onStepChange(clampStepIndex(next, totalSteps)); };

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/80 p-3 space-y-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button type="button" aria-label="Reset" onClick={() => jump(0)} className={BTN}><RotateCcw className="h-4 w-4" /></button>
          <button type="button" aria-label="Step Back" disabled={stepIndex <= 0} onClick={() => jump(stepIndex - 1)} className={BTN}><SkipBack className="h-4 w-4" /></button>
          <button
            type="button"
            aria-label={isPlaying ? 'Pause' : 'Play'}
            onClick={() => { if (atEnd) onStepChange(0); onPlayingChange(!isPlaying); }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-indigo-500"
          >
            {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            {isPlaying ? 'Pause' : 'Play'}
          </button>
          <button type="button" aria-label="Step Forward" disabled={atEnd} onClick={() => jump(stepIndex + 1)} className={BTN}><SkipForward className="h-4 w-4" /></button>
        </div>
        <div className="flex items-center gap-3 text-xs text-slate-300">
          <span data-testid="step-counter" className="font-mono tabular-nums text-slate-200">
            Step {stepIndex + 1} / {Math.max(1, totalSteps)}
          </span>
          <label className="flex items-center gap-1.5">
            <span className="text-slate-400">Speed</span>
            <select aria-label="Playback speed" value={String(speedMs)} onChange={(e) => onSpeedChange(Number(e.target.value))} className="rounded-md border border-slate-700 bg-slate-800 px-2 py-1 text-slate-100">
              {SPEED_OPTIONS.map((opt) => <option key={opt.ms} value={opt.ms}>{opt.label}</option>)}
            </select>
          </label>
        </div>
      </div>
      <input type="range" aria-label="Timeline scrubber" min={0} max={maxIndex} value={stepIndex} onChange={(e) => jump(Number(e.target.value))} className="w-full accent-indigo-500 cursor-pointer" />
      <p data-testid="step-narration" className="break-words rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 font-mono text-xs text-slate-200 sm:text-sm">{narration}</p>
    </section>
  );
}
