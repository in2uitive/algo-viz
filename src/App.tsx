import { useState } from 'react';
import { DpView } from './components/DpView';
import { GraphView } from './components/GraphView';
import { HashingView } from './components/HashingView';
import { HeapView } from './components/HeapView';
import { SortingView } from './components/SortingView';
import { SystemDesignView } from './components/SystemDesignView';

type Track = 'algorithms' | 'system-design';
type AlgoModule = 'sorting' | 'hashing' | 'dp' | 'heap' | 'graph';

const TRACKS: readonly { id: Track; label: string }[] = [
  { id: 'algorithms', label: 'Algorithms' },
  { id: 'system-design', label: 'System Design' },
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
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div>
            <h1 className="text-xl font-bold tracking-tight">AlgoViz</h1>
            <p className="text-xs text-slate-400">Interactive Algorithm &amp; System Design Visualizer</p>
          </div>
          <nav aria-label="Learning tracks" className="flex gap-2">
            {TRACKS.map((track) => (
              <button
                key={track.id}
                type="button"
                aria-pressed={activeTrack === track.id}
                onClick={() => setActiveTrack(track.id)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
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
      <main className="mx-auto max-w-5xl px-6 py-6">
        {activeTrack === 'algorithms' ? (
          <div className="space-y-4">
            <div role="tablist" aria-label="Algorithm modules" className="flex flex-wrap gap-2">
              {ALGO_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={activeAlgo === tab.id}
                  onClick={() => setActiveAlgo(tab.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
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
        ) : (
          <SystemDesignView />
        )}
      </main>
    </div>
  );
}
