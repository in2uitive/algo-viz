import { useMemo, useState } from 'react';
import { RAG_CODE } from '../engine/pseudocode';
import { RAG_CHUNKS, RAG_SCENARIOS, generateRagTrace, type RagOptions, type RagPhase, type RagScenario, type RagSnapshot, type RagStatus } from '../engine/rag';
import { DEFAULT_SPEED_MS, clampStepIndex } from '../engine/trace';
import { CodePanel } from './CodePanel';
import { PlaybackControls } from './PlaybackControls';
import { ProblemBanner } from './ProblemBanner';

const STATUS_STYLE: Readonly<Record<RagStatus, string>> = {
  waiting: 'text-slate-600',
  scored: 'bg-slate-800 text-slate-300',
  retrieved: 'bg-indigo-950 text-indigo-200',
  skipped: 'text-slate-500',
  packed: 'bg-emerald-950 text-emerald-300',
  dropped: 'bg-rose-950 text-rose-300',
};
const SELECT = 'rounded-md border border-slate-700 bg-slate-800 px-2 py-1 font-mono text-slate-100';

const STAGES: readonly { phase: RagPhase; label: string }[] = [
  { phase: 'embed', label: 'Embed' },
  { phase: 'score', label: 'Score' },
  { phase: 'retrieve', label: 'Top-k' },
  { phase: 'rerank', label: 'Rerank' },
  { phase: 'pack', label: 'Pack' },
  { phase: 'answer', label: 'Answer' },
];

function Flowchart({ state, scenario, topK, budget, rerank }: { state: RagSnapshot; scenario: RagScenario } & RagOptions) {
  const active = STAGES.findIndex((s) => s.phase === state.phase);
  const source = state.rows.find((r) => r.id === scenario.answerId);
  const lostAt = source?.status === 'skipped' ? 'retrieve' : source?.status === 'dropped' ? 'pack' : null;
  const detail: Readonly<Record<RagPhase, string>> = {
    embed: 'question to vector',
    score: `against ${state.rows.length} chunks`,
    retrieve: `keep ${topK} of ${state.rows.length}`,
    rerank: rerank ? `reorder those ${topK}` : 'off, skipped',
    pack: `${state.usedTokens}/${budget} tokens`,
    answer: state.outcome === null ? 'from context only' : state.outcome === 'grounded' ? 'grounded' : 'not found',
  };
  const tone = (phase: RagPhase, i: number) => {
    if (phase === lostAt) return 'border-rose-500/60 bg-rose-950/40 text-rose-200';
    if (i === active) return 'border-amber-400 bg-amber-950/40 text-amber-200';
    if (phase === 'rerank' && !rerank) return 'border-dashed border-slate-700 text-slate-500';
    return i < active ? 'border-indigo-500/40 bg-indigo-950/35 text-indigo-200' : 'border-slate-800 bg-slate-900/50 text-slate-500';
  };
  return (
    <div data-testid="rag-flow" className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/70 p-2 font-mono text-[10px] sm:p-2.5">
      <p className="rounded-md border border-dashed border-slate-700 px-2 py-1 text-slate-400">Done beforehand, not covered here: docs → chunks → embed → vector index (searched in step 2)</p>
      <ol className="grid grid-cols-3 gap-1.5 lg:grid-cols-6">
        {STAGES.map(({ phase, label }, i) => (
          <li key={phase} aria-current={i === active ? 'step' : undefined} className="flex items-center gap-1.5">
            <div className={`flex-1 self-stretch rounded-md border px-2 py-1 transition ${tone(phase, i)} ${i === active ? 'ring-1 ring-amber-400/50' : ''}`}>
              <div className="font-semibold">{i + 1}. {label}</div>
              <div className="opacity-80">{phase === lostAt ? 'right chunk lost' : detail[phase]}</div>
            </div>
            <span aria-hidden="true" className={`text-sm font-bold ${i === STAGES.length - 1 ? 'invisible' : 'text-slate-400'}`}>→</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function ChunkTable({ state }: { state: RagSnapshot }) {
  return (
    <div data-testid="rag-chunks" className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/70 p-2 sm:p-2.5">
      <table className="w-full text-left text-[11px]">
        <thead className="text-[10px] text-slate-500">
          <tr><th className="px-1 pb-1 sm:px-2">chunk</th><th className="pb-1 text-right sm:w-14">tokens</th><th className="px-2 pb-1 sm:w-32 sm:px-3">similarity</th><th className="pb-1 text-right sm:w-14">rerank</th><th className="pb-1 pl-2 text-center sm:w-24">status</th></tr>
        </thead>
        <tbody>
          {state.rows.map((row) => (
            <tr key={row.id} className={`border-t border-slate-800/70 ${row.id === state.activeId ? 'bg-amber-950/40 text-amber-100' : row.status === 'skipped' ? 'text-slate-500' : 'text-slate-200'}`}>
              <td className="px-1 py-1.5 sm:px-2"><div className="font-mono font-semibold">{row.id}</div><div className="hidden text-[10px] opacity-75 sm:block">{row.text}</div></td>
              <td className="text-right font-mono tabular-nums">{row.tokens}</td>
              <td className="px-2 font-mono tabular-nums sm:px-3">
                {row.status === 'waiting' ? '—' : row.similarity.toFixed(2)}
                <div className="mt-0.5 h-1.5 rounded bg-slate-800"><div style={{ width: `${row.status === 'waiting' ? 0 : Math.max(0, row.similarity * 100)}%` }} className="h-full rounded bg-sky-500 transition-all duration-300" /></div>
              </td>
              <td className="text-right font-mono tabular-nums">{row.relevance?.toFixed(2) ?? '—'}</td>
              <td className="pl-2 text-center"><span className={`inline-block w-full rounded px-1 py-0.5 font-mono text-[10px] font-semibold ${STATUS_STYLE[row.status]}`}>{row.status}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PromptAndAnswer({ state, scenario, budget }: { state: RagSnapshot; scenario: RagScenario; budget: number }) {
  const tone = state.outcome === 'grounded' ? 'border-emerald-500/50 bg-emerald-950/30' : state.outcome ? 'border-rose-500/50 bg-rose-950/30' : 'border-slate-800 bg-slate-950/70';
  return (
    <div className="grid gap-3 text-xs md:grid-cols-2">
      <div data-testid="rag-context" className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/70 p-3">
        <div className="flex items-center justify-between"><span className="font-semibold text-slate-200">Context sent to the model</span><span className="font-mono text-[11px] text-slate-300">{state.usedTokens}/{budget} tokens</span></div>
        <div className="flex h-7 overflow-hidden rounded-md border border-slate-700 bg-slate-900">
          {state.rows.filter((r) => r.status === 'packed').map((r) => (
            <div key={r.id} title={`${r.id}: ${r.tokens} tokens`} style={{ width: `${(r.tokens / budget) * 100}%` }} className="truncate border-r border-slate-950 bg-emerald-700 px-1.5 text-center font-mono text-[10px] leading-7 text-white">{r.id}</div>
          ))}
        </div>
      </div>
      <div data-testid="rag-answer" className={`space-y-1 rounded-xl border p-3 transition ${tone}`}>
        <div className="font-semibold text-slate-200">{state.outcome === null ? 'Answer pending' : state.outcome === 'grounded' ? 'Grounded answer' : 'Not found'}</div>
        <p className="text-slate-300">{state.outcome === null ? 'Waiting for context.' : state.outcome === 'grounded' ? <>{scenario.answer} <span className="font-mono text-emerald-300">[{scenario.answerId}]</span></> : 'I could not find that in our help centre.'}</p>
      </div>
    </div>
  );
}

export function RagView() {
  const [scenario, setScenario] = useState(RAG_SCENARIOS[0]);
  const [topK, setTopK] = useState(3);
  const [budget, setBudget] = useState(800);
  const [rerank, setRerank] = useState(true);
  const [stepIndex, setStepIndex] = useState(Infinity); // clamped below, so every run opens on its answer
  const [isPlaying, setIsPlaying] = useState(false);
  const [speedMs, setSpeedMs] = useState(DEFAULT_SPEED_MS);
  const trace = useMemo(() => generateRagTrace(scenario, { topK, budget, rerank }), [scenario, topK, budget, rerank]);
  const safeIdx = clampStepIndex(stepIndex, trace.steps.length);
  const step = trace.steps[safeIdx];
  const showResult = () => { setStepIndex(Infinity); setIsPlaying(false); };

  return (
    <div className="space-y-4">
      <ProblemBanner
        testId="rag-banner"
        title="RAG Retrieval (Retrieval-Augmented Generation at Query Time)"
        realWorldUses="Support bots, internal search, docs assistants"
        goal="Answer from your own documents: find the few chunks that matter, put them in the prompt, and have the model cite them or say it does not know."
        whenToUse="Use when answers depend on private or changing documents. Skip it when all the material fits in one prompt."
        howToRead="Similarity picks the top k, the reranker reorders only those, and the budget decides which reach the model. Turn reranking off or set k=1 to see the right chunk get lost."
        scenarios={RAG_SCENARIOS}
        activeScenarioId={scenario.id}
        onSelectScenario={(id) => { setScenario(RAG_SCENARIOS.find((s) => s.id === id) ?? RAG_SCENARIOS[0]); showResult(); }}
      />
      <section className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/70 p-3 sm:p-4">
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
          <label className="flex items-center gap-1.5">Top-k
            <select aria-label="Top-k" value={topK} onChange={(e) => { setTopK(Number(e.target.value)); showResult(); }} className={SELECT}>
              {RAG_CHUNKS.map((_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-1.5">Token budget
            <select aria-label="Token budget" value={budget} onChange={(e) => { setBudget(Number(e.target.value)); showResult(); }} className={SELECT}>
              {[400, 800, 1200].map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
          </label>
          <button type="button" aria-pressed={rerank} onClick={() => { setRerank(!rerank); showResult(); }} className={`rounded-md border px-3 py-1.5 font-medium transition ${rerank ? 'border-indigo-400/60 bg-indigo-600 text-white' : 'border-slate-700 bg-slate-800 text-slate-300'}`}>Rerank: {rerank ? 'ON' : 'OFF'}</button>
        </div>
        <p className="rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs text-slate-300">Question: <span className="font-semibold text-slate-100">{scenario.question}</span> <span className="font-mono text-[11px] text-sky-300">embeds to [{scenario.vec.join(', ')}]</span></p>
        <Flowchart state={step.state} scenario={scenario} topK={topK} budget={budget} rerank={rerank} />
        <ChunkTable state={step.state} />
        <PromptAndAnswer state={step.state} scenario={scenario} budget={budget} />
      </section>
      <PlaybackControls stepIndex={safeIdx} totalSteps={trace.steps.length} isPlaying={isPlaying} speedMs={speedMs} narration={step.description} onStepChange={setStepIndex} onPlayingChange={setIsPlaying} onSpeedChange={setSpeedMs} />
      <CodePanel template={RAG_CODE} activeLineId={step.state.phase} />
    </div>
  );
}
