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

interface MapNode {
  readonly id: string;
  readonly label: string;
  readonly target: LlmTargetTab;
}

const INNER_NODES: readonly MapNode[] = [
  { id: 'ln1', label: 'LayerNorm', target: 'residual-norm' },
  { id: 'attn', label: 'Self-Attention', target: 'self-attention' },
  { id: 'kv', label: 'KV Cache', target: 'kv-cache' },
  { id: 'res1', label: '+ Residual', target: 'residual-norm' },
  { id: 'ln2', label: 'LayerNorm', target: 'residual-norm' },
  { id: 'ffn', label: 'FFN / MLP', target: 'ffn' },
  { id: 'res2', label: '+ Residual', target: 'residual-norm' },
];

function LayerMinimap({ active, onNavigate }: { active: LlmTargetTab; onNavigate: (tab: LlmTargetTab) => void }) {
  const btnCls = (target: LlmTargetTab) =>
    active === target
      ? 'border-emerald-400 bg-emerald-600/25 text-emerald-100 ring-1 ring-emerald-400/60 font-semibold'
      : 'border-slate-800 bg-slate-950/70 text-slate-400 hover:border-slate-700 hover:text-slate-200';

  return (
    <aside
      data-testid="layer-minimap"
      aria-label="Transformer layer map"
      className="hidden lg:block lg:sticky lg:top-4 lg:self-start rounded-xl border border-slate-800 bg-slate-900/75 p-3 space-y-2 text-[11px] font-mono"
    >
      <div className="flex items-center justify-between">
        <span className="font-sans text-xs font-semibold text-slate-200">Layer Map</span>
        <button type="button" onClick={() => onNavigate('overview')} className="text-[10px] text-indigo-300 hover:text-indigo-200">
          Full view
        </button>
      </div>
      <button type="button" aria-current={active === 'embeddings' ? 'step' : undefined} onClick={() => onNavigate('embeddings')} className={`w-full rounded-md border px-2 py-1.5 text-left transition ${btnCls('embeddings')}`}>
        {active === 'embeddings' ? '▸ ' : ''}Embeddings
      </button>
      <div className="text-center text-[10px] text-slate-600">↓</div>
      <div className="rounded-lg border border-dashed border-indigo-500/40 bg-slate-950/40 p-1.5 space-y-1">
        <div className="px-1 text-[9px] text-indigo-300/80">× N Transformer Block</div>
        {INNER_NODES.map((node) => (
          <button
            key={node.id}
            type="button"
            aria-current={active === node.target ? 'step' : undefined}
            onClick={() => onNavigate(node.target)}
            className={`w-full rounded-md border px-2 py-1 text-left transition ${btnCls(node.target)}`}
          >
            {active === node.target ? '▸ ' : ''}{node.label}
          </button>
        ))}
      </div>
      <div className="text-center text-[10px] text-slate-600">↓</div>
      <button type="button" aria-current={active === 'softmax-sampling' ? 'step' : undefined} onClick={() => onNavigate('softmax-sampling')} className={`w-full rounded-md border px-2 py-1.5 text-left transition ${btnCls('softmax-sampling')}`}>
        {active === 'softmax-sampling' ? '▸ ' : ''}Output Softmax
      </button>
    </aside>
  );
}

export function LlmView() {
  const [active, setActive] = useState<LlmTargetTab>('overview');
  return (
    <div className="space-y-3 sm:space-y-4">
      <div role="tablist" aria-label="LLM modules" className="-mx-1 flex flex-nowrap gap-1.5 overflow-x-auto px-1 pb-1 sm:mx-0 sm:flex-wrap sm:gap-2 sm:overflow-visible sm:px-0 sm:pb-0">
        {MODULES.map((mod) => (
          <button key={mod.id} type="button" role="tab" aria-selected={active === mod.id} disabled={!mod.enabled} onClick={() => setActive(mod.id)} className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-medium transition sm:py-1.5 ${active === mod.id ? 'bg-emerald-600 text-white' : 'border border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200 disabled:opacity-45'}`}>
            {mod.label}
          </button>
        ))}
      </div>
      {active === 'overview' ? (
        <TransformerBlockView onNavigate={setActive} enabledTabs={ENABLED_SET} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1fr_184px]">
          <div className="min-w-0">
            {active === 'embeddings' && <EmbeddingsView />}
            {active === 'self-attention' && <SelfAttentionView />}
            {active === 'kv-cache' && <KvCacheView />}
            {active === 'ffn' && <FfnView />}
            {active === 'residual-norm' && <ResidualNormView onNavigate={setActive} />}
            {active === 'softmax-sampling' && <SoftmaxSamplingView />}
          </div>
          <LayerMinimap active={active} onNavigate={setActive} />
        </div>
      )}
    </div>
  );
}
