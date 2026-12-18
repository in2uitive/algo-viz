import type { TraceResult, TraceStep } from './trace';

export const MAX_SERVERS = 6;
export const SERVER_COLORS = ['#6366f1', '#10b981', '#f59e0b', '#ec4899', '#06b6d4', '#a855f7'] as const;

export interface RingNode { readonly id: string; readonly server: string; readonly vnodeIndex: number; readonly angle: number; readonly color: string }
export interface RingKey { readonly key: string; readonly angle: number; readonly owner: string | null; readonly vnodeId: string | null; readonly wrapped: boolean; readonly migratedFrom: string | null }
export type ConsistentHashOp = 'init' | 'add' | 'remove' | 'lookup';
export interface ConsistentHashSnapshot {
  readonly servers: readonly string[]; readonly vnodesPerServer: number; readonly ringNodes: readonly RingNode[]; readonly keys: readonly RingKey[];
  readonly activeKey: string | null; readonly activeNodeId: string | null; readonly migratedKeys: readonly string[]; readonly migratedPercent: number;
  readonly op: ConsistentHashOp; readonly statusMessage: string | null;
}
export interface ConsistentHashScenario { readonly id: string; readonly label: string; readonly summary: string; readonly servers: readonly string[]; readonly keys: readonly string[]; readonly vnodesPerServer: number }

export const CONSISTENT_HASH_SCENARIOS: readonly ConsistentHashScenario[] = [
  { id: 'cache-cluster', label: 'Distributed Cache Cluster', summary: '3 Redis nodes caching sessions with 2 virtual nodes each', servers: ['cache-a', 'cache-b', 'cache-c'], keys: ['session:42', 'user:108', 'cart:901', 'feed:77', 'token:15', 'profile:303'], vnodesPerServer: 2 },
  { id: 'sharded-db', label: 'Sharded DB Cluster', summary: '4 DB shards partitioning customer orders across the ring', servers: ['shard-1', 'shard-2', 'shard-3', 'shard-4'], keys: ['order:1001', 'order:2045', 'inv:55', 'acct:88', 'pay:412', 'ship:620'], vnodesPerServer: 2 },
];

export function hashAngle(label: string): number {
  let h = 2166136261;
  for (let i = 0; i < label.length; i += 1) { h ^= label.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) % 360;
}

export function buildRingNodes(servers: readonly string[], vnodesPerServer: number): RingNode[] {
  const count = Math.max(1, Math.min(3, Math.floor(vnodesPerServer)));
  const nodes: RingNode[] = [];
  servers.forEach((server, sIdx) => {
    const color = SERVER_COLORS[sIdx % SERVER_COLORS.length];
    for (let v = 0; v < count; v += 1) { const id = `${server}#v${v}`; nodes.push({ id, server, vnodeIndex: v, angle: hashAngle(id), color }); }
  });
  return nodes.sort((a, b) => a.angle - b.angle || a.id.localeCompare(b.id));
}

export function routeKey(key: string, ringNodes: readonly RingNode[], prevOwner: string | null = null): RingKey {
  const angle = hashAngle(key);
  if (ringNodes.length === 0) return { key, angle, owner: null, vnodeId: null, wrapped: false, migratedFrom: prevOwner };
  const found = ringNodes.find((n) => n.angle >= angle);
  const target = found ?? ringNodes[0];
  return { key, angle, owner: target.server, vnodeId: target.id, wrapped: !found, migratedFrom: prevOwner && prevOwner !== target.server ? prevOwner : null };
}

function snap(index: number, op: ConsistentHashOp, servers: readonly string[], vnodesPerServer: number, ringNodes: readonly RingNode[], keys: readonly RingKey[], description: string, extra?: Partial<ConsistentHashSnapshot>): TraceStep<ConsistentHashSnapshot> {
  return {
    index, description,
    state: {
      servers: [...servers], vnodesPerServer, ringNodes: ringNodes.map((n) => ({ ...n })), keys: keys.map((k) => ({ ...k })),
      activeKey: extra?.activeKey ?? null, activeNodeId: extra?.activeNodeId ?? null,
      migratedKeys: [...(extra?.migratedKeys ?? [])], migratedPercent: extra?.migratedPercent ?? 0, op, statusMessage: extra?.statusMessage ?? null,
    },
  };
}

const wrapResult = (algorithm: string, steps: readonly TraceStep<ConsistentHashSnapshot>[]): TraceResult<ConsistentHashSnapshot> => ({
  algorithm, complexity: { time: 'O(log(S·V)) lookup', space: 'O(S·V)' }, steps,
});

export function generateRingInitTrace(servers: readonly string[], keys: readonly string[], vnodes: number): TraceResult<ConsistentHashSnapshot> {
  const ringNodes = buildRingNodes(servers, vnodes);
  const unrouted = keys.map((k) => ({ key: k, angle: hashAngle(k), owner: null, vnodeId: null, wrapped: false, migratedFrom: null }));
  const routed = keys.map((k) => routeKey(k, ringNodes));
  return wrapResult('Consistent Hashing (Init)', [
    snap(0, 'init', servers, vnodes, ringNodes, unrouted, `Placed ${servers.length} servers × ${vnodes} vnodes (${ringNodes.length} ring points) across 0°–359°.`),
    snap(1, 'init', servers, vnodes, ringNodes, routed, ringNodes.length === 0 ? 'No servers on ring — keys have no owner.' : `Routed ${routed.length} keys clockwise to their first ring virtual node.`),
  ]);
}

export function generateAddServerTrace(servers: readonly string[], keys: readonly string[], vnodes: number, rawName: string): TraceResult<ConsistentHashSnapshot> {
  const name = rawName.trim();
  const baseNodes = buildRingNodes(servers, vnodes);
  const baseKeys = keys.map((k) => routeKey(k, baseNodes));
  const err = !name ? 'Server name cannot be blank.' : servers.includes(name) ? `Server "${name}" already exists on ring.` : servers.length >= MAX_SERVERS ? `Maximum ${MAX_SERVERS} servers reached.` : null;
  if (err) return wrapResult('Consistent Hashing (Add)', [snap(0, 'add', servers, vnodes, baseNodes, baseKeys, err, { statusMessage: err })]);
  const nextServers = [...servers, name];
  const nextNodes = buildRingNodes(nextServers, vnodes);
  const prevMap = new Map(baseKeys.map((k) => [k.key, k.owner]));
  const nextKeys = keys.map((k) => routeKey(k, nextNodes, prevMap.get(k) ?? null));
  const migrated = nextKeys.filter((k) => prevMap.get(k.key) !== k.owner).map((k) => k.key);
  const pct = keys.length > 0 ? Math.round((migrated.length / keys.length) * 100) : 0;
  const firstAdded = nextNodes.find((n) => n.server === name)?.id ?? null;
  const migratedTarget = nextKeys.find((k) => k.key === migrated[0])?.vnodeId ?? firstAdded;
  return wrapResult('Consistent Hashing (Add)', [
    snap(0, 'add', servers, vnodes, baseNodes, baseKeys, `Before adding ${name}: ${servers.length} servers hold ${keys.length} keys.`),
    snap(1, 'add', nextServers, vnodes, nextNodes, baseKeys, `Hashed ${vnodes} virtual node(s) for ${name} onto the ring.`, { activeNodeId: firstAdded }),
    snap(2, 'add', nextServers, vnodes, nextNodes, nextKeys, `Added ${name}: ${migrated.length}/${keys.length} keys (${pct}%) migrated clockwise; untouched keys stayed cached.`, { activeKey: migrated[0] ?? null, activeNodeId: migratedTarget, migratedKeys: migrated, migratedPercent: pct }),
  ]);
}

export function generateRemoveServerTrace(servers: readonly string[], keys: readonly string[], vnodes: number, serverName: string): TraceResult<ConsistentHashSnapshot> {
  const baseNodes = buildRingNodes(servers, vnodes);
  const baseKeys = keys.map((k) => routeKey(k, baseNodes));
  if (!servers.includes(serverName)) return wrapResult('Consistent Hashing (Remove)', [snap(0, 'remove', servers, vnodes, baseNodes, baseKeys, `Server "${serverName}" not found on ring.`, { statusMessage: `Server "${serverName}" not found on ring.` })]);
  const nextServers = servers.filter((s) => s !== serverName);
  const nextNodes = buildRingNodes(nextServers, vnodes);
  const prevMap = new Map(baseKeys.map((k) => [k.key, k.owner]));
  const nextKeys = keys.map((k) => routeKey(k, nextNodes, prevMap.get(k) ?? null));
  const migrated = nextKeys.filter((k) => prevMap.get(k.key) !== k.owner).map((k) => k.key);
  const pct = keys.length > 0 ? Math.round((migrated.length / keys.length) * 100) : 0;
  const rmDesc = nextNodes.length === 0 ? `Removed ${serverName}: No servers on ring (${migrated.length}/${keys.length} keys unowned).` : `Removed ${serverName}: ${migrated.length}/${keys.length} keys (${pct}%) migrated to their next clockwise server.`;
  return wrapResult('Consistent Hashing (Remove)', [
    snap(0, 'remove', servers, vnodes, baseNodes, baseKeys, `Preparing to remove ${serverName} and its ${vnodes} virtual node(s).`, { activeNodeId: baseNodes.find((n) => n.server === serverName)?.id ?? null }),
    snap(1, 'remove', nextServers, vnodes, nextNodes, nextKeys, rmDesc, { activeKey: migrated[0] ?? null, migratedKeys: migrated, migratedPercent: pct }),
  ]);
}

export function generateLookupKeyTrace(servers: readonly string[], keys: readonly string[], vnodes: number, rawKey: string): TraceResult<ConsistentHashSnapshot> {
  const key = rawKey.trim();
  const ringNodes = buildRingNodes(servers, vnodes);
  const allKeys = key && !keys.includes(key) ? [...keys, key] : keys;
  const routed = allKeys.map((k) => routeKey(k, ringNodes));
  if (!key) return wrapResult('Consistent Hashing (Lookup)', [snap(0, 'lookup', servers, vnodes, ringNodes, routed, 'Lookup key cannot be blank.', { statusMessage: 'Lookup key cannot be blank.' })]);
  const hit = routed.find((k) => k.key === key) ?? routeKey(key, ringNodes);
  const s0 = snap(0, 'lookup', servers, vnodes, ringNodes, routed, `Hash("${key}") → ${hit.angle}° on ring.`, { activeKey: key });
  if (ringNodes.length === 0) return wrapResult('Consistent Hashing (Lookup)', [s0, snap(1, 'lookup', servers, vnodes, ringNodes, routed, `No servers on ring — lookup for "${key}" cannot be routed.`, { activeKey: key, statusMessage: 'No servers on ring' })]);
  const wrapNote = hit.wrapped ? ' (wrapped past 359° → 0°)' : '';
  return wrapResult('Consistent Hashing (Lookup)', [s0, snap(1, 'lookup', servers, vnodes, ringNodes, routed, `Walk clockwise from ${hit.angle}°${wrapNote} → routed "${key}" to ${hit.owner} (${hit.vnodeId}).`, { activeKey: key, activeNodeId: hit.vnodeId })]);
}
