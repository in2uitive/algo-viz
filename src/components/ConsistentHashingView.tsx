import { useState } from 'react';
import {
  CONSISTENT_HASH_SCENARIOS, MAX_SERVERS, SERVER_COLORS,
  generateAddServerTrace, generateLookupKeyTrace, generateRemoveServerTrace, generateRingInitTrace,
  type ConsistentHashSnapshot,
} from '../engine/consistentHashing';
import { CONSISTENT_HASH_CODE, activeConsistentHashLine } from '../engine/pseudocode';
import { DEFAULT_SPEED_MS, clampStepIndex } from '../engine/trace';
import { CodePanel } from './CodePanel';
import { PlaybackControls } from './PlaybackControls';
import { ProblemBanner } from './ProblemBanner';

const polar = (deg: number, r: number) => {
  const rad = ((deg - 90) * Math.PI) / 180;
  return { x: 150 + r * Math.cos(rad), y: 150 + r * Math.sin(rad) };
};

function RingSvg({ state }: { state: ConsistentHashSnapshot }) {
  const kObj = state.keys.find((k) => k.key === state.activeKey) ?? null;
  const nObj = state.ringNodes.find((n) => n.id === state.activeNodeId) ?? null;
  const kPt = kObj ? polar(kObj.angle, 84) : null;
  const nPt = nObj ? polar(nObj.angle, 104) : null;
  return (
    <svg data-testid="hash-ring-svg" viewBox="0 0 300 300" className="mx-auto h-56 w-56 max-w-full select-none sm:h-64 sm:w-64">
      <circle cx={150} cy={150} r={104} fill="none" stroke="#334155" strokeWidth="2.5" />
      {[0, 90, 180, 270].map((deg) => { const pt = polar(deg, 126); return <text key={deg} x={pt.x} y={pt.y + 3} textAnchor="middle" className="fill-slate-500 text-[9px] font-mono">{deg}°</text>; })}
      {kPt && nPt && <line x1={kPt.x} y1={kPt.y} x2={nPt.x} y2={nPt.y} stroke="#fbbf24" strokeWidth="2" strokeDasharray="4 3" />}
      {state.ringNodes.map((n) => {
        const pt = polar(n.angle, 104); const hi = state.activeNodeId === n.id; const s = hi ? 7 : 5;
        return <g key={n.id} data-testid="ring-vnode"><rect x={pt.x - s} y={pt.y - s} width={s * 2} height={s * 2} rx="2" fill={n.color} stroke={hi ? '#fef08a' : '#0f172a'} strokeWidth={hi ? 2 : 1.5} /><title>{`${n.id} (${n.angle}°)`}</title></g>;
      })}
      {state.keys.map((k) => {
        const pt = polar(k.angle, 84); const act = state.activeKey === k.key; const mig = state.migratedKeys.includes(k.key);
        return <g key={k.key} data-testid="ring-key"><circle cx={pt.x} cy={pt.y} r={act ? 5.5 : 4} fill={act ? '#fbbf24' : mig ? '#34d399' : '#94a3b8'} stroke="#0f172a" strokeWidth="1.2" /><title>{`${k.key} (${k.angle}°) → ${k.owner ?? 'unowned'}`}</title></g>;
      })}
      <text x={150} y={146} textAnchor="middle" className="fill-slate-300 text-[11px] font-semibold">{state.ringNodes.length === 0 ? 'No servers on ring' : `${state.servers.length} servers`}</text>
      <text x={150} y={162} textAnchor="middle" className="fill-slate-500 text-[10px] font-mono">{state.ringNodes.length} vnodes · {state.keys.length} keys</text>
    </svg>
  );
}

function RoutingTable({ state }: { state: ConsistentHashSnapshot }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-2 text-xs">
      <div className="flex items-center justify-between">
        <span className="font-semibold text-slate-200">Key Routing &amp; Migration</span>
        <span data-testid="migration-badge" className="rounded border border-emerald-500/30 bg-emerald-950/80 px-2 py-0.5 font-mono text-[11px] text-emerald-300">Migrated: {state.migratedKeys.length}/{state.keys.length} ({state.migratedPercent}%)</span>
      </div>
      <div className="grid gap-1.5 sm:grid-cols-2">
        {state.keys.map((k) => {
          const act = state.activeKey === k.key; const mig = state.migratedKeys.includes(k.key);
          const cls = act ? 'border-amber-400/70 bg-amber-950/40 text-amber-100' : mig ? 'border-emerald-500/50 bg-emerald-950/30 text-emerald-200' : 'border-slate-800 bg-slate-900/70 text-slate-300';
          return <div key={k.key} className={`flex items-center justify-between rounded-md border px-2 py-1 font-mono text-[11px] ${cls}`}><span className="truncate">{k.key} <span className="text-slate-500">{k.angle}°</span></span><span className="shrink-0 pl-2 font-semibold">{k.owner ?? 'none'}{k.wrapped ? ' ↻' : ''}</span></div>;
        })}
      </div>
    </div>
  );
}

interface RingControlsProps {
  vnodes: number; servers: readonly string[]; serverInput: string; keyInput: string; statusMessage: string | null;
  onVnodes: (v: number) => void; onServerInput: (v: string) => void; onKeyInput: (v: string) => void;
  onAddServer: () => void; onRemoveServer: (name: string) => void; onLookup: () => void;
}

function RingControls(p: RingControlsProps) {
  return (
    <div className="space-y-2.5 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1.5 text-slate-300">
          Vnodes
          <select aria-label="Virtual nodes per server" value={p.vnodes} onChange={(e) => p.onVnodes(Number(e.target.value))} className="rounded-md border border-slate-700 bg-slate-800 px-2 py-1 text-slate-100">
            {[1, 2, 3].map((v) => <option key={v} value={v}>{v} / server</option>)}
          </select>
        </label>
        <input aria-label="New server name" value={p.serverInput} onChange={(e) => p.onServerInput(e.target.value)} placeholder={`e.g. cache-d (max ${MAX_SERVERS})`} className="min-w-28 flex-1 rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100 sm:w-36 sm:flex-none sm:py-1" />
        <button type="button" onClick={p.onAddServer} className="rounded-md bg-indigo-600 px-2.5 py-1.5 font-medium text-white hover:bg-indigo-500 sm:py-1">Add Server</button>
        <input aria-label="Lookup key" value={p.keyInput} onChange={(e) => p.onKeyInput(e.target.value)} placeholder="e.g. session:99" className="min-w-28 flex-1 rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100 sm:w-36 sm:flex-none sm:py-1" />
        <button type="button" onClick={p.onLookup} className="rounded-md border border-amber-500/40 bg-amber-950/40 px-2.5 py-1.5 font-medium text-amber-200 hover:bg-amber-900/50 sm:py-1">Lookup Key</button>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-slate-400">Servers ({p.servers.length}/{MAX_SERVERS}):</span>
        {p.servers.map((s, idx) => (
          <span key={s} className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-800 px-2.5 py-0.5 text-slate-200">
            <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: SERVER_COLORS[idx % SERVER_COLORS.length] }} />{s}
            <button type="button" aria-label={`Remove ${s}`} onClick={() => p.onRemoveServer(s)} className="text-slate-400 hover:text-rose-400">×</button>
          </span>
        ))}
        {p.statusMessage && <span className="text-amber-300">{p.statusMessage}</span>}
      </div>
    </div>
  );
}

export function ConsistentHashingView() {
  const init = CONSISTENT_HASH_SCENARIOS[0];
  const [scenarioId, setScenarioId] = useState(init.id);
  const [servers, setServers] = useState<readonly string[]>(init.servers);
  const [keys, setKeys] = useState<readonly string[]>(init.keys);
  const [vnodes, setVnodes] = useState(init.vnodesPerServer);
  const [serverInput, setServerInput] = useState('');
  const [keyInput, setKeyInput] = useState('');
  const [trace, setTrace] = useState(() => generateRingInitTrace(init.servers, init.keys, init.vnodesPerServer));
  const [stepIndex, setStepIndex] = useState(trace.steps.length - 1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speedMs, setSpeedMs] = useState(DEFAULT_SPEED_MS);
  const safeIdx = clampStepIndex(stepIndex, trace.steps.length);
  const step = trace.steps[safeIdx];

  const runTrace = (next: ReturnType<typeof generateRingInitTrace>) => { setTrace(next); setStepIndex(next.steps.length - 1); setIsPlaying(false); };
  const selectScenario = (id: string) => {
    const sc = CONSISTENT_HASH_SCENARIOS.find((s) => s.id === id) ?? init;
    setScenarioId(sc.id); setServers(sc.servers); setKeys(sc.keys); setVnodes(sc.vnodesPerServer);
    runTrace(generateRingInitTrace(sc.servers, sc.keys, sc.vnodesPerServer));
  };
  const handleAddServer = () => {
    const next = generateAddServerTrace(servers, keys, vnodes, serverInput);
    setServers(next.steps[next.steps.length - 1].state.servers);
    if (!next.steps[0].state.statusMessage) setServerInput('');
    runTrace(next);
  };
  const handleLookup = () => {
    const trimmed = keyInput.trim();
    if (trimmed && !keys.includes(trimmed)) setKeys([...keys, trimmed]);
    runTrace(generateLookupKeyTrace(servers, keys, vnodes, keyInput));
  };

  return (
    <div className="space-y-4">
      <ProblemBanner testId="consistent-hash-banner" title="Consistent Hashing Ring" realWorldUses="Amazon DynamoDB, Apache Cassandra, Redis Cluster, CDN edge routing" goal="Distribute keys across a 0°–359° ring so adding or removing a server only remaps ~1/N keys instead of rehashing the entire cluster." whenToUse="Use for distributed caches, sharded databases, and sticky load balancers where servers scale up/down dynamically and cache invalidation storms must be minimized." howToRead="Squares = server virtual nodes (1–3 per server), dots = hashed keys routed clockwise (↻ = wrapped past 359° → 0°), emerald = migrated keys, amber = active lookup." scenarios={CONSISTENT_HASH_SCENARIOS} activeScenarioId={scenarioId} onSelectScenario={selectScenario} />
      <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 space-y-3 sm:p-4">
        <RingControls vnodes={vnodes} servers={servers} serverInput={serverInput} keyInput={keyInput} statusMessage={step.state.statusMessage} onVnodes={(v) => { setVnodes(v); runTrace(generateRingInitTrace(servers, keys, v)); }} onServerInput={setServerInput} onKeyInput={setKeyInput} onAddServer={handleAddServer} onRemoveServer={(name) => { const next = generateRemoveServerTrace(servers, keys, vnodes, name); setServers(next.steps[next.steps.length - 1].state.servers); runTrace(next); }} onLookup={handleLookup} />
        <div className="grid items-center gap-4 md:grid-cols-[270px_1fr]"><RingSvg state={step.state} /><RoutingTable state={step.state} /></div>
      </section>
      <PlaybackControls stepIndex={safeIdx} totalSteps={trace.steps.length} isPlaying={isPlaying} speedMs={speedMs} narration={step.description} onStepChange={setStepIndex} onPlayingChange={setIsPlaying} onSpeedChange={setSpeedMs} />
      <CodePanel template={CONSISTENT_HASH_CODE} activeLineId={activeConsistentHashLine(step.state, step.description)} />
    </div>
  );
}
