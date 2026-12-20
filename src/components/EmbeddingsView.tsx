import { useMemo, useState } from 'react';
import { EMBED_SCENARIOS, generateEmbeddingsTrace, type EmbeddingsSnapshot } from '../engine/embeddings';
import { activeEmbeddingsLine, EMBEDDINGS_CODE } from '../engine/pseudocode';
import { DEFAULT_SPEED_MS, clampStepIndex } from '../engine/trace';
import { CodePanel } from './CodePanel';
import { PlaybackControls } from './PlaybackControls';
import { ProblemBanner } from './ProblemBanner';

interface MiniMatrixProps {
  title: string;
  accent: string;
  tokens: readonly string[];
  dim: number;
  matrix: readonly (readonly number[])[];
  isRowVisible: (rowIdx: number) => boolean;
  activeRow: number | null;
  highlightAll?: boolean;
}

function cellBg(val: number, hidden: boolean): string {
  if (hidden) return 'rgba(30,41,59,0.45)';
  const alpha = Math.min(0.68, Math.max(0.14, Math.abs(val) * 0.55));
  return val >= 0 ? `rgba(16,185,129,${alpha})` : `rgba(244,63,94,${alpha})`;
}

function MiniMatrix({ title, accent, tokens, dim, matrix, isRowVisible, activeRow, highlightAll }: MiniMatrixProps) {
  return (
    <div className={`min-w-0 rounded-xl border bg-slate-950/75 p-2.5 space-y-1.5 transition-all duration-300 ${highlightAll ? 'border-amber-400/50' : 'border-slate-800'}`}>
      <div className={`text-[11px] font-semibold ${accent}`}>{title}</div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[210px] table-fixed border-separate border-spacing-0.5 text-center font-mono text-[10px]">
          <thead>
            <tr>
              <th className="w-16 px-1 py-0.5 text-left text-[10px] text-slate-500">pos</th>
              {Array.from({ length: dim }, (_, d) => (
                <th key={d} className="rounded bg-slate-800/80 py-0.5 text-slate-400">d{d}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {tokens.map((tok, p) => {
              const hidden = !isRowVisible(p);
              const isAct = activeRow === p;
              return (
                <tr key={`${tok}-${p}`}>
                  <th className={`truncate rounded px-1 py-1 text-left whitespace-nowrap transition-colors duration-300 ${isAct ? 'bg-amber-500/25 text-amber-100 ring-1 ring-amber-400/60' : 'bg-slate-800/50 text-slate-300'}`}>
                    {p}:{tok}
                  </th>
                  {Array.from({ length: dim }, (_, d) => {
                    const val = matrix[p]?.[d] ?? 0;
                    return (
                      <td
                        key={d}
                        style={{ backgroundColor: cellBg(val, hidden) }}
                        className={`h-7 rounded px-0.5 tabular-nums text-slate-100 transition-all duration-300 ${isAct ? 'ring-1 ring-amber-400/50 font-semibold' : ''}`}
                      >
                        {hidden ? '—' : val.toFixed(2)}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function EmbeddingsEquation({ state }: { state: EmbeddingsSnapshot }) {
  if (state.tokens.length === 0) {
    return (
      <div data-testid="embeddings-heatmap" className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 font-mono text-xs text-slate-500">
        Enter text above to inspect token vectors.
      </div>
    );
  }
  const { phase, activeRow } = state;
  const embVis = (p: number) => phase === 'position' || phase === 'combine' || (phase === 'lookup' && activeRow !== null && p <= activeRow);
  const peVis = (p: number) => phase === 'combine' || (phase === 'position' && activeRow !== null && p <= activeRow);
  const outVis = (p: number) => phase === 'combine' && activeRow !== null && p <= activeRow;
  const eqAct = phase === 'combine' ? activeRow : null;
  const opActive = phase === 'combine';

  return (
    <div data-testid="embeddings-heatmap" className="grid items-center gap-2 lg:grid-cols-[1fr_auto_1fr_auto_1fr]">
      <MiniMatrix
        title="Token Embedding (emb)"
        accent="text-sky-300"
        tokens={state.tokens}
        dim={state.dim}
        matrix={state.emb}
        isRowVisible={embVis}
        activeRow={phase === 'lookup' ? activeRow : eqAct}
        highlightAll={phase === 'lookup'}
      />
      <div className={`text-center font-mono text-lg font-bold transition-all duration-300 ${opActive ? 'scale-110 text-amber-300' : 'text-slate-600'}`}>+</div>
      <MiniMatrix
        title="Positional Encoding (PE)"
        accent="text-violet-300"
        tokens={state.tokens}
        dim={state.dim}
        matrix={state.posEnc}
        isRowVisible={peVis}
        activeRow={phase === 'position' ? activeRow : eqAct}
        highlightAll={phase === 'position'}
      />
      <div className={`text-center font-mono text-lg font-bold transition-all duration-300 ${opActive ? 'scale-110 text-amber-300' : 'text-slate-600'}`}>=</div>
      <MiniMatrix
        title="Combined (emb + PE)"
        accent="text-emerald-300"
        tokens={state.tokens}
        dim={state.dim}
        matrix={state.combined}
        isRowVisible={outVis}
        activeRow={eqAct}
        highlightAll={phase === 'combine'}
      />
    </div>
  );
}

export function EmbeddingsView() {
  const [scenarioId, setScenarioId] = useState(EMBED_SCENARIOS[0].id);
  const [text, setText] = useState(EMBED_SCENARIOS[0].text);
  const trace = useMemo(() => generateEmbeddingsTrace(text), [text]);
  const [stepIndex, setStepIndex] = useState(trace.steps.length - 1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speedMs, setSpeedMs] = useState(DEFAULT_SPEED_MS);
  const safeIdx = clampStepIndex(stepIndex, trace.steps.length);
  const step = trace.steps[safeIdx];

  return (
    <div className="space-y-4">
      <ProblemBanner
        testId="embeddings-banner"
        title="Tokenizer, Embeddings & Positional Encoding"
        realWorldUses="GPT tiktoken, SentencePiece, Sinusoidal PE / RoPE in every LLM"
        goal="Convert raw text into token IDs, look up dense embedding vectors, and inject token order using alternating sin/cos positional encodings."
        whenToUse="Required at the entry of every Transformer because Self-Attention is permutation-invariant without positional encodings."
        howToRead="Watch emb + PE = combined fill in row-by-row with amber highlights. Try 'Order matters' to see both 'dog' rows share identical emb but end up distinct after adding PE."
        scenarios={EMBED_SCENARIOS}
        activeScenarioId={scenarioId}
        onSelectScenario={(id) => {
          const sc = EMBED_SCENARIOS.find((s) => s.id === id);
          if (sc) { setScenarioId(sc.id); setText(sc.text); setStepIndex(generateEmbeddingsTrace(sc.text).steps.length - 1); setIsPlaying(false); }
        }}
      />
      <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 space-y-3 sm:p-4">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input
            aria-label="Prompt text"
            value={text}
            onChange={(e) => { setText(e.target.value); setScenarioId('custom'); setIsPlaying(false); }}
            placeholder="Type up to 6 words..."
            className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-sm text-slate-100"
          />
          <span className="rounded-md bg-slate-800 px-2.5 py-1 font-mono text-indigo-300">d={step.state.dim}</span>
        </div>
        <div data-testid="token-chips" className="flex flex-wrap gap-1.5 font-mono text-xs">
          {step.state.tokens.map((tok, i) => (
            <span key={`${tok}-${i}`} className="rounded-md border border-amber-500/40 bg-amber-950/40 px-2 py-1 text-amber-100">
              {tok} <span className="text-amber-300/70">#{step.state.tokenIds[i]}</span>
            </span>
          ))}
        </div>
        <EmbeddingsEquation state={step.state} />
      </section>
      <PlaybackControls stepIndex={safeIdx} totalSteps={trace.steps.length} isPlaying={isPlaying} speedMs={speedMs} narration={step.description} onStepChange={setStepIndex} onPlayingChange={setIsPlaying} onSpeedChange={setSpeedMs} />
      <CodePanel template={EMBEDDINGS_CODE} activeLineId={activeEmbeddingsLine(step.state)} />
    </div>
  );
}
