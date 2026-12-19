import type { ReactNode } from 'react';

export interface BannerScenario {
  readonly id: string;
  readonly label: string;
  readonly summary: string;
}

interface ProblemBannerProps {
  testId: string;
  title: string;
  realWorldUses: string;
  goal: ReactNode;
  whenToUse: ReactNode;
  howToRead: ReactNode;
  scenarios: readonly BannerScenario[];
  activeScenarioId: string;
  onSelectScenario: (id: string) => void;
  extra?: ReactNode;
}

export function ProblemBanner({
  testId,
  title,
  realWorldUses,
  goal,
  whenToUse,
  howToRead,
  scenarios,
  activeScenarioId,
  onSelectScenario,
  extra,
}: ProblemBannerProps) {
  const activeScenario = scenarios.find((s) => s.id === activeScenarioId);
  return (
    <section
      data-testid={testId}
      className="rounded-xl border border-indigo-500/25 bg-indigo-950/20 px-3 py-2.5 text-xs leading-relaxed text-slate-300 space-y-2 sm:px-4 sm:py-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold text-indigo-300">{title}</h2>
        <span className="rounded-md border border-indigo-500/30 bg-slate-900/80 px-2 py-0.5 text-[11px] text-slate-300">
          <span className="text-indigo-300 font-medium">Real-world:</span> {realWorldUses}
        </span>
      </div>

      <div className="space-y-1">
        <p><span className="font-semibold text-slate-200">Goal:</span> {goal}</p>
        <p data-testid="when-to-use"><span className="font-semibold text-emerald-300">When to use:</span> {whenToUse}</p>
        <p className="text-slate-400"><span className="font-semibold text-slate-300">How to read:</span> {howToRead}</p>
      </div>

      {extra}

      <div className="flex flex-wrap items-center gap-1.5 border-t border-indigo-500/15 pt-2">
        <span className="font-semibold text-slate-300">Scenarios:</span>
        {scenarios.map((sc) => (
          <button
            key={sc.id}
            type="button"
            onClick={() => onSelectScenario(sc.id)}
            className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
              activeScenarioId === sc.id
                ? 'bg-indigo-600 text-white'
                : 'border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
            }`}
          >
            {sc.label}
          </button>
        ))}
        {activeScenario && <span className="text-[11px] text-slate-400">{activeScenario.summary}</span>}
      </div>
    </section>
  );
}
