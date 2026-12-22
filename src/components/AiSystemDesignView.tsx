import { useState } from 'react';
import { LlmServingView } from './LlmServingView';
import { RagView } from './RagView';

const MODULES = [
  { label: 'RAG Retrieval', View: RagView },
  { label: 'LLM Serving', View: LlmServingView },
];

export function AiSystemDesignView() {
  const [active, setActive] = useState(MODULES[0]);
  return (
    <div className="space-y-3 sm:space-y-4">
      <div role="tablist" aria-label="AI system design modules" className="-mx-1 flex flex-nowrap gap-1.5 overflow-x-auto px-1 pb-1 sm:mx-0 sm:flex-wrap sm:gap-2 sm:overflow-visible sm:px-0 sm:pb-0">
        {MODULES.map((mod) => (
          <button key={mod.label} type="button" role="tab" aria-selected={active === mod} onClick={() => setActive(mod)} className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-medium transition sm:py-1.5 ${active === mod ? 'bg-emerald-600 text-white' : 'border border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'}`}>
            {mod.label}
          </button>
        ))}
      </div>
      <active.View />
    </div>
  );
}
