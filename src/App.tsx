import { useState } from 'react';
import { AiSystemDesignView } from './components/AiSystemDesignView';
import { DpView } from './components/DpView';
import { GraphView } from './components/GraphView';
import { HashingView } from './components/HashingView';
import { HeapView } from './components/HeapView';
import { LlmView } from './components/LlmView';
import { SortingView } from './components/SortingView';
import { SystemDesignView } from './components/SystemDesignView';

type Track = 'algorithms' | 'system-design' | 'llm' | 'ai-system-design';
type AlgoModule = 'sorting' | 'hashing' | 'dp' | 'heap' | 'graph';

const TRACKS: readonly { id: Track; label: string }[] = [
  { id: 'algorithms', label: 'Algorithms' },
  { id: 'system-design', label: 'System Design' },
  { id: 'llm', label: 'LLM' },
  { id: 'ai-system-design', label: 'AI System Design' },
];

const ALGO_TABS: readonly { id: AlgoModule; label: string }[] = [
  { id: 'sorting', label: 'Sorting' },
  { id: 'hashing', label: 'Hashing' },
  { id: 'dp', label: 'Dynamic Programming' },
  { id: 'heap', label: 'Heap' },
  { id: 'graph', label: 'Graph' },
];

export function App() {
  const [activeTrack, setActiveTrack] = useState<Track>('algorithms');
  const [activeAlgo, setActiveAlgo] = useState<AlgoModule>('sorting');

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="border-b border-slate-800 bg-slate-900/70">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-3.5 py-3 sm:gap-4 sm:px-6 sm:py-4">
          <div>
            <h1 className="text-lg font-bold tracking-tight sm:text-xl">HowItRuns</h1>
            <p className="text-[11px] text-slate-400 sm:text-xs">Interactive Algorithms, System Design, LLM &amp; AI System Design Visualizer</p>
          </div>
          <nav aria-label="Learning tracks" className="flex flex-wrap gap-2">
            {TRACKS.map((track) => (
              <button
                key={track.id}
                type="button"
                aria-pressed={activeTrack === track.id}
                onClick={() => setActiveTrack(track.id)}
                className={`rounded-lg px-3 py-2 text-xs font-semibold transition sm:px-3.5 sm:py-1.5 ${
                  activeTrack === track.id
                    ? 'bg-indigo-600 text-white'
                    : 'border border-slate-800 bg-slate-900 text-slate-300 hover:text-white'
                }`}
              >
                {track.label}
              </button>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-3.5 py-4 sm:px-6 sm:py-6">
        {activeTrack === 'algorithms' ? (
          <div className="space-y-3 sm:space-y-4">
            <div role="tablist" aria-label="Algorithm modules" className="-mx-1 flex flex-nowrap gap-1.5 overflow-x-auto px-1 pb-1 sm:mx-0 sm:flex-wrap sm:gap-2 sm:overflow-visible sm:px-0 sm:pb-0">
              {ALGO_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={activeAlgo === tab.id}
                  onClick={() => setActiveAlgo(tab.id)}
                  className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-medium transition sm:py-1.5 ${
                    activeAlgo === tab.id
                      ? 'bg-emerald-600 text-white'
                      : 'border border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            {activeAlgo === 'sorting' && <SortingView />}
            {activeAlgo === 'hashing' && <HashingView />}
            {activeAlgo === 'dp' && <DpView />}
            {activeAlgo === 'heap' && <HeapView />}
            {activeAlgo === 'graph' && <GraphView />}
          </div>
        ) : activeTrack === 'system-design' ? (
          <SystemDesignView />
        ) : activeTrack === 'llm' ? (
          <LlmView />
        ) : (
          <AiSystemDesignView />
        )}
      </main>
    </div>
  );
}
