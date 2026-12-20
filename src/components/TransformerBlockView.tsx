import { useState } from 'react';
import { TRANSFORMER_BLOCK_CODE } from '../engine/pseudocode';
import { CodePanel } from './CodePanel';
import { ProblemBanner, type BannerScenario } from './ProblemBanner';

export type LlmTargetTab =
  | 'overview'
  | 'embeddings'
  | 'self-attention'
  | 'kv-cache'
  | 'ffn'
  | 'residual-norm'
  | 'softmax-sampling';

interface BlockStage {
  readonly id: string;
  readonly label: string;
  readonly detail: string;
  readonly target?: LlmTargetTab;
  readonly tone: string;
  readonly enabled: boolean;
}

const LAYER_SCENARIOS: readonly (BannerScenario & { readonly layers: number })[] = [
  { id: 'small', label: 'Small (12 Layers)', summary: 'GPT-2 Small / BERT-Base depth (12 stacked Transformer blocks)', layers: 12 },
  { id: 'llama8b', label: 'Llama-8B (32 Layers)', summary: 'Modern decoder LLM stack (32 blocks with Pre-Norm + KV Cache)', layers: 32 },
  { id: 'frontier', label: 'Frontier (96 Layers)', summary: 'Large-scale GPT-3/4 class stack (96 blocks amplifying skip-connection need)', layers: 96 },
];

export function TransformerBlockView({
  onNavigate,
  enabledTabs,
}: {
  onNavigate: (tab: LlmTargetTab) => void;
  enabledTabs: ReadonlySet<LlmTargetTab>;
}) {
  const [layers, setLayers] = useState(12);
  const [scenarioId, setScenarioId] = useState('small');

  const innerStages: readonly BlockStage[] = [
    { id: 'ln1', label: 'LayerNorm', detail: 'μ=0, σ=1 pre-norm', target: 'residual-norm', tone: 'border-sky-500/40 bg-sky-950/40 text-sky-200', enabled: enabledTabs.has('residual-norm') },
    { id: 'attn', label: 'Self-Attention', detail: 'Q/K/V + causal mask', target: 'self-attention', tone: 'border-indigo-500/50 bg-indigo-950/50 text-indigo-200', enabled: enabledTabs.has('self-attention') },
    { id: 'kv', label: 'KV Cache', detail: 'Reuse past K/V slots', target: 'kv-cache', tone: 'border-cyan-500/40 bg-cyan-950/40 text-cyan-200', enabled: enabledTabs.has('kv-cache') },
    { id: 'res1', label: '+ Residual', detail: 'x = x + attn(x)', target: 'residual-norm', tone: 'border-emerald-500/40 bg-emerald-950/40 text-emerald-200', enabled: enabledTabs.has('residual-norm') },
    { id: 'ln2', label: 'LayerNorm', detail: 'μ=0, σ=1 pre-norm', target: 'residual-norm', tone: 'border-sky-500/40 bg-sky-950/40 text-sky-200', enabled: enabledTabs.has('residual-norm') },
    { id: 'ffn', label: 'FFN / MLP', detail: 'd → 4d (GELU) → d', target: 'ffn', tone: 'border-violet-500/50 bg-violet-950/50 text-violet-200', enabled: enabledTabs.has('ffn') },
    { id: 'res2', label: '+ Residual', detail: 'x = x + ffn(x)', target: 'residual-norm', tone: 'border-emerald-500/40 bg-emerald-950/40 text-emerald-200', enabled: enabledTabs.has('residual-norm') },
  ];

  const StageBtn = ({ stage }: { stage: BlockStage }) => (
    <button
      type="button"
      disabled={!stage.enabled || !stage.target}
      onClick={() => stage.target && onNavigate(stage.target)}
      className={`rounded-lg border px-3 py-2 text-left transition hover:brightness-125 disabled:opacity-50 ${stage.tone}`}
    >
      <div className="text-xs font-semibold">{stage.label}</div>
      <div className="text-[10px] opacity-80 font-mono">{stage.detail}</div>
    </button>
  );

  return (
    <div className="space-y-4">
      <ProblemBanner
        testId="transformer-banner"
        title="Full Transformer Block (End-to-End LLM Map)"
        realWorldUses="GPT, Claude, Gemini, Llama, Mistral decoder architectures"
        goal="See how every module connects from raw text input to next-token prediction, and click any block to jump directly into its interactive step-by-step visualizer."
        whenToUse="Start here to orient yourself in the full forward pass before zooming into Attention, FFN, LayerNorm/Residuals, KV Cache, Embeddings, or Output Softmax."
        howToRead="Tokens enter at the left/top, pass through N identical Pre-Norm Transformer blocks (with KV Cache during decoding), and exit through the LM Head + Softmax."
        scenarios={LAYER_SCENARIOS}
        activeScenarioId={scenarioId}
        onSelectScenario={(id) => {
          const found = LAYER_SCENARIOS.find((s) => s.id === id);
          if (found) { setScenarioId(found.id); setLayers(found.layers); }
        }}
      />
      <section data-testid="transformer-pipeline" className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 space-y-4 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <label className="flex items-center gap-2 text-slate-300">
            Stacked Blocks
            <select
              aria-label="Transformer layers"
              value={layers}
              onChange={(e) => {
                const next = Number(e.target.value);
                setLayers(next);
                const match = LAYER_SCENARIOS.find((s) => s.layers === next);
                setScenarioId(match ? match.id : 'custom');
              }}
              className="rounded-md border border-slate-700 bg-slate-800 px-2 py-1 font-mono text-slate-100"
            >
              {[1, 6, 12, 32, 96].map((n) => <option key={n} value={n}>{n} layers</option>)}
            </select>
          </label>
          <span data-testid="block-repeat-badge" className="rounded-md border border-indigo-500/40 bg-indigo-950/60 px-2.5 py-1 font-mono text-indigo-200">
            × {layers} layers ({layers * 2} residual skips)
          </span>
        </div>

        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <StageBtn
              stage={{ id: 'embed', label: 'Tokenizer & Embed', detail: 'text → IDs → emb + PE', target: 'embeddings', tone: 'border-amber-500/40 bg-amber-950/40 text-amber-200', enabled: enabledTabs.has('embeddings') }}
            />
            <span className="text-slate-500 font-mono text-xs">→</span>
          </div>

          <div className="rounded-xl border border-dashed border-indigo-500/40 bg-slate-950/60 p-3 space-y-2.5">
            <div className="flex items-center justify-between text-[11px] font-mono text-indigo-300">
              <span>Transformer Block (Pre-Norm)</span>
              <span>repeat × {layers}</span>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {innerStages.map((s) => <StageBtn key={s.id} stage={s} />)}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-slate-500 font-mono text-xs">→</span>
            <StageBtn
              stage={{ id: 'softmax', label: 'Output Softmax', detail: 'logits → T/top-k/p → token', target: 'softmax-sampling', tone: 'border-rose-500/40 bg-rose-950/40 text-rose-200', enabled: enabledTabs.has('softmax-sampling') }}
            />
          </div>
        </div>
      </section>
      <CodePanel template={TRANSFORMER_BLOCK_CODE} activeLineId={null} />
    </div>
  );
}
