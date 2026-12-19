import { useState } from 'react';
import type { CodeTemplate } from '../engine/pseudocode';

interface CodePanelProps {
  template: CodeTemplate;
  activeLineId: string | null;
}

export function CodePanel({ template, activeLineId }: CodePanelProps) {
  const [practiceMode, setPracticeMode] = useState(false);
  const [revealedIds, setRevealedIds] = useState<ReadonlySet<string>>(() => new Set());

  const togglePractice = () => {
    setPracticeMode((prev) => !prev);
    setRevealedIds(new Set());
  };

  const revealLine = (id: string) => {
    setRevealedIds((prev) => new Set(prev).add(id));
  };

  return (
    <section data-testid="code-panel" className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 space-y-2.5 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">Python</span>
          <span className="font-mono font-semibold text-indigo-300">{template.title}</span>
          <span className="text-slate-500">·</span>
          <span className="text-slate-400">{template.useCase}</span>
        </div>
        <button
          type="button"
          onClick={togglePractice}
          className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition ${
            practiceMode
              ? 'border-amber-400/50 bg-amber-950/60 text-amber-200'
              : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
          }`}
        >
          {practiceMode ? 'Show Full Code' : 'Practice Blanks'}
        </button>
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-950/90 py-2 font-mono text-[11px] sm:text-xs">
        {template.lines.map((line, idx) => {
          const isActive = activeLineId === line.id;
          const isBlank = practiceMode && Boolean(line.blankHint) && !revealedIds.has(line.id);
          return (
            <div
              key={line.id}
              data-code-active={isActive ? 'true' : 'false'}
              className={`flex items-start gap-3 px-3 py-1 transition ${
                isActive ? 'border-l-2 border-indigo-400 bg-indigo-500/20 text-indigo-100' : 'border-l-2 border-transparent text-slate-300'
              }`}
            >
              <span className="w-5 shrink-0 select-none text-right text-slate-600">{idx + 1}</span>
              {isBlank ? (
                <button
                  type="button"
                  onClick={() => revealLine(line.id)}
                  className="rounded border border-dashed border-amber-400/60 bg-amber-950/40 px-2 py-0.5 text-left text-amber-200 hover:bg-amber-900/50"
                >
                  {'# TODO: '}{line.blankHint}{' — click to peek'}
                </button>
              ) : (
                <pre className="whitespace-pre-wrap">{line.text}</pre>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
