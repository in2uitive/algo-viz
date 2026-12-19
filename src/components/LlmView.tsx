import { useState } from 'react';
import { EmbeddingsView } from './EmbeddingsView';
import { FfnView } from './FfnView';
import { KvCacheView } from './KvCacheView';
import { ResidualNormView } from './ResidualNormView';
import { SelfAttentionView } from './SelfAttentionView';
import { SoftmaxSamplingView } from './SoftmaxSamplingView';
import { TransformerBlockView, type LlmTargetTab } from './TransformerBlockView';

const MODULES: readonly { id: LlmTargetTab; label: string; enabled: boolean }[] = [
  { id: 'overview', label: 'Full Block', enabled: true },
  { id: 'embeddings', label: 'Embeddings', enabled: true },
  { id: 'self-attention', label: 'Self-Attention', enabled: true },
  { id: 'kv-cache', label: 'KV Cache', enabled: true },
  { id: 'ffn', label: 'FFN / MLP', enabled: true },
  { id: 'residual-norm', label: 'Residual & LayerNorm', enabled: true },
  { id: 'softmax-sampling', label: 'Output Softmax', enabled: true },
];

const ENABLED_SET = new Set<LlmTargetTab>(MODULES.filter((m) => m.enabled).map((m) => m.id));

export function LlmView() {
  const [active, setActive] = useState<LlmTargetTab>('self-attention');
  return (
    <div className="space-y-3 sm:space-y-4">
      <div role="tablist" aria-label="LLM modules" className="-mx-1 flex flex-nowrap gap-1.5 overflow-x-auto px-1 pb-1 sm:mx-0 sm:flex-wrap sm:gap-2 sm:overflow-visible sm:px-0 sm:pb-0">
        {MODULES.map((mod) => (
          <button key={mod.id} type="button" role="tab" aria-selected={active === mod.id} disabled={!mod.enabled} onClick={() => setActive(mod.id)} className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-medium transition sm:py-1.5 ${active === mod.id ? 'bg-emerald-600 text-white' : 'border border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200 disabled:opacity-45'}`}>
            {mod.label}
          </button>
        ))}
      </div>
      {active === 'overview' && <TransformerBlockView onNavigate={setActive} enabledTabs={ENABLED_SET} />}
      {active === 'embeddings' && <EmbeddingsView />}
      {active === 'self-attention' && <SelfAttentionView />}
      {active === 'kv-cache' && <KvCacheView />}
      {active === 'ffn' && <FfnView />}
      {active === 'residual-norm' && <ResidualNormView />}
      {active === 'softmax-sampling' && <SoftmaxSamplingView />}
    </div>
  );
}
