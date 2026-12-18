import { useState } from 'react';
import { DpView } from './components/DpView';
import { GraphView } from './components/GraphView';
import { HashingView } from './components/HashingView';
import { HeapView } from './components/HeapView';
import { SortingView } from './components/SortingView';
import { SystemDesignView } from './components/SystemDesignView';

type ModuleTab = 'sorting' | 'hashing' | 'dp' | 'heap' | 'graph' | 'system-design';

const TABS: readonly { id: ModuleTab; label: string; enabled: boolean }[] = [
  { id: 'sorting', label: 'Sorting', enabled: true },
  { id: 'hashing', label: 'Hashing', enabled: true },
  { id: 'dp', label: 'Dynamic Programming', enabled: true },
  { id: 'heap', label: 'Heap', enabled: true },
  { id: 'graph', label: 'Graph', enabled: true },
  { id: 'system-design', label: 'System Design', enabled: true },
];

export function App() {
  const [activeTab, setActiveTab] = useState<ModuleTab>('sorting');
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="border-b border-slate-800 bg-slate-900/70">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div>
            <h1 className="text-xl font-bold tracking-tight">AlgoViz</h1>
            <p className="text-xs text-slate-400">Interactive Algorithm &amp; System Design Visualizer</p>
          </div>
          <nav aria-label="Algorithm modules" className="flex gap-2">
            {TABS.map((tab) => (
              <button key={tab.id} type="button" disabled={!tab.enabled} onClick={() => setActiveTab(tab.id)} className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${activeTab === tab.id ? 'bg-indigo-600 text-white' : 'border border-slate-800 bg-slate-900 text-slate-400 disabled:opacity-50'}`}>
                {tab.label}
              </button>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-6 py-6">
        {activeTab === 'sorting' && <SortingView />}
        {activeTab === 'hashing' && <HashingView />}
        {activeTab === 'dp' && <DpView />}
        {activeTab === 'heap' && <HeapView />}
        {activeTab === 'graph' && <GraphView />}
        {activeTab === 'system-design' && <SystemDesignView />}
      </main>
    </div>
  );
}
