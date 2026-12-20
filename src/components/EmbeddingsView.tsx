import { useMemo, useState } from 'react';
import { EMBED_SCENARIOS, generateEmbeddingsTrace, type EmbeddingsSnapshot } from '../engine/embeddings';
import { activeEmbeddingsLine, EMBEDDINGS_CODE } from '../engine/pseudocode';
import { DEFAULT_SPEED_MS, clampStepIndex } from '../engine/trace';
import { CodePanel } from './CodePanel';
import { PlaybackControls } from './PlaybackControls';
import { ProblemBanner } from './ProblemBanner';

function EmbedHeatmap({ state }: { state: EmbeddingsSnapshot }) {
  const mat = state.phase === 'lookup' ? state.emb : state.phase === 'position' ? state.posEnc : state.phase === 'combine' ? state.combined : [];
  const label = state.phase === 'lookup' ? 'Token Embedding (emb)' : state.phase === 'position' ? 'Positional Encoding (PE)' : state.phase === 'combine' ? 'Combined (emb + PE)' : 'Awaiting lookup';

  return (
    <div data-testid="embeddings-heatmap" className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-2">
      <div className="text-xs font-semibold text-sky-300">{label}</div>
      {state.tokens.length === 0 ? (
        <p className="font-mono text-xs text-slate-500">Enter text above to inspect token vectors.</p>
      ) : (
        <table className="w-full min-w-[340px] table-fixed border-separate border-spacing-1 text-center font-mono text-xs">
          <thead>
            <tr>
              <th className="w-28 px-2 py-1 text-left text-[11px] text-slate-500 sm:w-32">pos / token</th>
              {Array.from({ length: state.dim }, (_, d) => (
                <th key={d} className="rounded bg-slate-800/80 px-2 py-1 text-slate-300">d{d}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {state.tokens.map((tok, p) => {
              const hidden = state.phase === 'tokenize' || (state.activeRow !== null && p > state.activeRow);
              const isAct = state.activeRow === p;
              return (
                <tr key={`${tok}-${p}`}>
                  <th className={`truncate rounded px-2 py-1.5 text-left whitespace-nowrap ${isAct ? 'bg-amber-500/25 text-amber-100 ring-1 ring-amber-400/60' : 'bg-slate-800/60 text-amber-200'}`}>{p}: {tok}</th>
                  {Array.from({ length: state.dim }, (_, d) => {
                    const val = mat[p]?.[d] ?? 0;
                    const bg = hidden
                      ? 'rgba(30,41,59,0.5)'
                      : val >= 0
                        ? `rgba(16,185,129,${Math.min(0.65, Math.max(0.12, Math.abs(val) * 0.55))})`
                        : `rgba(244,63,94,${Math.min(0.65, Math.max(0.12, Math.abs(val) * 0.55))})`;
                    return (
                      <td key={d} style={{ backgroundColor: bg }} className={`h-8 rounded px-2 py-1.5 tabular-nums text-slate-100 ${isAct ? 'ring-1 ring-amber-400/40' : ''}`}>
                        {hidden ? '—' : val.toFixed(2)}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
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
        howToRead="Emerald cells = positive vector values, rose = negative. Try the 'Order matters' scenario to see two identical 'dog' tokens get distinct final vectors."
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
        <EmbedHeatmap state={step.state} />
      </section>
      <PlaybackControls stepIndex={safeIdx} totalSteps={trace.steps.length} isPlaying={isPlaying} speedMs={speedMs} narration={step.description} onStepChange={setStepIndex} onPlayingChange={setIsPlaying} onSpeedChange={setSpeedMs} />
      <CodePanel template={EMBEDDINGS_CODE} activeLineId={activeEmbeddingsLine(step.state)} />
    </div>
  );
}
