import type { ConsistentHashSnapshot } from './consistentHashing';
import type { DpProblem, DpSnapshot } from './dp';
import type { EmbeddingsSnapshot } from './embeddings';
import type { FfnSnapshot } from './ffn';
import type { GraphAlgorithm, GraphSnapshot } from './graph';
import type { HashMode, HashSnapshot } from './hashing';
import type { HeapOpKind, HeapSnapshot } from './heap';
import type { KvCacheSnapshot } from './kvCache';
import type { LruSnapshot } from './lruCache';
import type { RateLimiterMode, RateLimiterSnapshot } from './rateLimiter';
import type { ResidualNormSnapshot } from './residualNorm';
import type { SelfAttentionSnapshot } from './selfAttention';
import type { SoftmaxSnapshot } from './softmaxSampling';
import type { SortingAlgorithm, SortingSnapshot } from './sorting';

export interface CodeLine {
  readonly id: string;
  readonly text: string;
  readonly blankHint?: string;
}

export interface CodeTemplate {
  readonly title: string;
  readonly useCase: string;
  readonly lines: readonly CodeLine[];
}

export const SORTING_CODE: Readonly<Record<SortingAlgorithm, CodeTemplate>> = {
  quicksort: {
    title: 'def partition(latencies, low, high):',
    useCase: 'In-memory search/telemetry ranking',
    lines: [
      { id: 'pivot', text: 'pivot, i = arr[high], low' },
      { id: 'loop', text: 'for j in range(low, high):' },
      { id: 'compare', text: '    if arr[j] <= pivot:', blankHint: 'Compare arr[j] against pivot' },
      { id: 'swap', text: '        arr[i], arr[j] = arr[j], arr[i]; i += 1', blankHint: 'Move smaller item into left partition & advance i' },
      { id: 'place', text: 'arr[i], arr[high] = arr[high], arr[i]; return i  # pivot settled', blankHint: 'Place pivot at partition boundary i' },
    ],
  },
  mergesort: {
    title: 'def merge_sorted_shards(arr, left, mid, right):',
    useCase: 'Stable log merge / external disk sort',
    lines: [
      { id: 'split', text: 'L, R = arr[left:mid + 1], arr[mid + 1:right + 1]' },
      { id: 'compare', text: 'while li < len(L) and ri < len(R):', blankHint: 'Loop while both halves have unread items' },
      { id: 'write', text: '    arr[w] = L[li] if L[li] <= R[ri] else R[ri]  # advance picked & w', blankHint: 'Pick smaller front element (<= keeps sort stable)' },
      { id: 'drain', text: 'arr[w:right + 1] = L[li:] + R[ri:]  # drain remaining half', blankHint: 'Drain whichever half still has items' },
    ],
  },
};

export const HASHING_CODE: Readonly<Record<HashMode, CodeTemplate>> = {
  chaining: {
    title: 'class GatewayCache:  # Separate Chaining',
    useCase: 'Redis-like bucketed KV store / URL shortener',
    lines: [
      { id: 'hash', text: 'idx = hash_key(key) % len(buckets)' },
      { id: 'lookup', text: 'chain = buckets[idx]  # scan bucket list for key', blankHint: 'Locate bucket chain & scan for matching key' },
      { id: 'mutate', text: 'upsert_or_remove(chain, key, value)', blankHint: 'Append new entry, update duplicate, or remove on delete' },
      { id: 'rehash', text: 'if size / len(buckets) > 0.75: resize_and_rehash(len(buckets) * 2)', blankHint: 'Check load factor > 0.75 and rehash into 2x buckets' },
    ],
  },
  probing: {
    title: 'class GatewayCache:  # Linear Probing',
    useCase: 'Cache-friendly open-addressed DNS / session table',
    lines: [
      { id: 'hash', text: 'idx = hash_key(key) % len(slots)' },
      { id: 'probe', text: 'while slots[idx].occupied or slots[idx].tombstone: idx = (idx + 1) % cap', blankHint: 'Probe forward past occupied slots and tombstones' },
      { id: 'delete', text: 'slots[found] = TOMBSTONE  # keep probe chain intact', blankHint: 'Mark deleted slot TOMBSTONE instead of empty' },
      { id: 'rehash', text: 'if size / len(slots) > 0.75: resize_and_rehash(len(slots) * 2)', blankHint: 'Double capacity and re-insert live entries only' },
    ],
  },
};

export const DP_CODE: Readonly<Record<DpProblem, CodeTemplate>> = {
  knapsack: {
    title: 'def pack_services(items, budget):',
    useCase: 'Cloud container RAM bin-packing / sprint planning',
    lines: [
      { id: 'init', text: 'dp = [[0] * (budget + 1) for _ in range(len(items) + 1)]' },
      { id: 'loop-i', text: 'for i, item in enumerate(items, 1):' },
      { id: 'loop-w', text: '    for w in range(1, budget + 1):' },
      { id: 'skip', text: '        if item.weight > w: dp[i][w] = dp[i - 1][w]', blankHint: 'Carry forward value above when item exceeds budget w' },
      { id: 'take', text: '        else: dp[i][w] = max(dp[i - 1][w], item.value + dp[i - 1][w - item.weight])', blankHint: 'Choose max(skip item, take item + remaining budget)' },
      { id: 'backtrack', text: '# backtrack: if dp[r][w] != dp[r - 1][w]: chosen.append(items[r - 1])', blankHint: 'Trace from dp[n][W] back to (0,0) to recover chosen items' },
    ],
  },
  lcs: {
    title: 'def compute_diff_lcs(seq_a, seq_b):',
    useCase: 'git diff / DNA sequence alignment',
    lines: [
      { id: 'init', text: 'dp = [[0] * (len(seq_b) + 1) for _ in range(len(seq_a) + 1)]' },
      { id: 'loop-i', text: 'for i in range(1, len(seq_a) + 1):' },
      { id: 'loop-j', text: '    for j in range(1, len(seq_b) + 1):' },
      { id: 'match', text: '        if seq_a[i - 1] == seq_b[j - 1]: dp[i][j] = 1 + dp[i - 1][j - 1]', blankHint: 'Extend diagonal subproblem by 1 on character match' },
      { id: 'mismatch', text: '        else: dp[i][j] = max(dp[i - 1][j], dp[i][j - 1])', blankHint: 'Carry best subsequence from up or left on mismatch' },
      { id: 'backtrack', text: '# backtrack: match -> step diagonal & emit char; else step max(up, left)', blankHint: 'Reconstruct common subsequence from dp[m][n]' },
    ],
  },
};

export function activeSortingLine(algorithm: SortingAlgorithm, state: SortingSnapshot, description: string): string | null {
  if (algorithm === 'quicksort') {
    if (description.startsWith('Place pivot') || description.startsWith('Pivot')) return 'place';
    if (state.swapIndices.length > 0) return 'swap';
    if (state.activeIndices.length > 0) return 'compare';
    if (state.pivotIndex !== null) return 'pivot';
    return null;
  }
  if (description.startsWith('Merge sorted')) return 'split';
  if (description.startsWith('Copy remaining')) return 'drain';
  if (state.swapIndices.length > 0) return 'write';
  if (state.activeIndices.length > 0) return 'compare';
  return null;
}

export function activeHashingLine(mode: HashMode, state: HashSnapshot, description: string): string | null {
  if (state.rehashing) return 'rehash';
  if (description.startsWith('Compute')) return 'hash';
  if (mode === 'probing') {
    if (description.startsWith('Deleted')) return 'delete';
    if (description.startsWith('Probe from') || state.probedBuckets.length > 0) return 'probe';
    return null;
  }
  if (description.startsWith('Inspect bucket') || description.startsWith('Found') || description.includes('not found')) return 'lookup';
  if (state.activeBucket !== null) return 'mutate';
  return null;
}

export const HEAP_CODE: Readonly<Record<HeapOpKind, CodeTemplate>> = {
  push: {
    title: 'def heappush(heap, value):',
    useCase: 'Insert job/event into priority queue in O(log n)',
    lines: [
      { id: 'append', text: 'heap.append(value); i = len(heap) - 1' },
      { id: 'compare', text: 'while i > 0 and higher_priority(heap[i], heap[(i - 1) // 2]):', blankHint: 'Compare child with parent (i - 1) // 2' },
      { id: 'swap', text: '    p = (i - 1) // 2; heap[i], heap[p] = heap[p], heap[i]; i = p', blankHint: 'Swap child up with parent and continue bubbling' },
    ],
  },
  pop: {
    title: 'def heappop(heap):',
    useCase: 'Dispatch highest-priority root in O(log n)',
    lines: [
      { id: 'extract', text: 'root = heap[0]; heap[0] = heap.pop()  # move last leaf to root', blankHint: 'Save root and promote last element to index 0' },
      { id: 'compare', text: 'best = pick_higher_priority_child(heap, 2*i + 1, 2*i + 2)', blankHint: 'Pick higher-priority child among left=2i+1 and right=2i+2' },
      { id: 'swap', text: 'if best != i: heap[i], heap[best] = heap[best], heap[i]; i = best', blankHint: 'Swap down with better child until heap order holds' },
    ],
  },
  heapify: {
    title: 'def heapify(arr):',
    useCase: 'Build priority queue from raw batch in O(n)',
    lines: [
      { id: 'loop', text: 'for i in range(len(arr) // 2 - 1, -1, -1):', blankHint: 'Start at last internal node (n // 2 - 1) down to 0' },
      { id: 'compare', text: '    best = pick_higher_priority_child(arr, 2*i + 1, 2*i + 2)', blankHint: 'Find best child in subtree rooted at i' },
      { id: 'swap', text: '    if best != i: arr[i], arr[best] = arr[best], arr[i]  # sift down', blankHint: 'Swap and continue sifting down subtree' },
    ],
  },
};

export function activeHeapLine(state: HeapSnapshot, description: string): string | null {
  if (state.op === 'push') {
    if (description.startsWith('Append')) return 'append';
    if (state.swapIndices.length > 0) return 'swap';
    return 'compare';
  }
  if (state.op === 'pop') {
    if (description.startsWith('Extract') || description.startsWith('Placed') || description.startsWith('Popped')) return 'extract';
    if (state.swapIndices.length > 0) return 'swap';
    return 'compare';
  }
  if (description.startsWith('Heapify complete')) return null;
  if (description.startsWith('Bottom-up') || description.startsWith('Sift down') || description.startsWith('Array has')) return 'loop';
  if (state.swapIndices.length > 0) return 'swap';
  return 'compare';
}

export const GRAPH_CODE: Readonly<Record<GraphAlgorithm, CodeTemplate>> = {
  bfs: {
    title: 'def bfs_shortest_hops(graph, start, target):',
    useCase: 'Unweighted shortest-hop routing / social separation',
    lines: [
      { id: 'init', text: 'queue = deque([start]); visited = {start}' },
      { id: 'pop', text: 'while queue: u = queue.popleft()', blankHint: 'Pop oldest node from front of FIFO queue' },
      { id: 'visit', text: '    for v in graph[u]:  # if v not in visited: mark & enqueue', blankHint: 'Skip visited neighbors; mark and enqueue new ones' },
      { id: 'done', text: '        if v == target: return reconstruct_path(parent, target)', blankHint: 'Stop early on first arrival — guaranteed fewest hops' },
    ],
  },
  dfs: {
    title: 'def dfs_traverse(graph, start, target):',
    useCase: 'Cycle detection / deep dependency path search',
    lines: [
      { id: 'init', text: 'stack = [start]; visited = set()' },
      { id: 'pop', text: 'while stack: u = stack.pop(); visited.add(u)', blankHint: 'Pop top node from LIFO stack and mark visited' },
      { id: 'push', text: '    for v in reversed(graph[u]):  # push unvisited neighbors', blankHint: 'Push unvisited neighbors onto stack to explore deep' },
      { id: 'done', text: '    if u == target: return reconstruct_path(parent, target)', blankHint: 'Return path when target is popped' },
    ],
  },
  dijkstra: {
    title: 'def dijkstra_shortest_path(graph, start, target):',
    useCase: 'GPS fastest route / lowest-latency RPC routing',
    lines: [
      { id: 'init', text: 'dist = {start: 0}; pq = [(0, start)]  # Min-Heap' },
      { id: 'pop', text: 'while pq: d, u = heapq.heappop(pq)  # settle closest node', blankHint: 'Pop lowest-distance node from Min-Heap (skip stale)' },
      { id: 'relax', text: '    for v, w in graph[u]:  # if d + w < dist[v]: update & heappush', blankHint: 'Relax edge if d + w improves best known dist[v]' },
      { id: 'done', text: '    if u == target: return reconstruct_path(parent, target), d', blankHint: 'First time target is popped gives optimal weighted cost' },
    ],
  },
};

export function activeGraphLine(algorithm: GraphAlgorithm, state: GraphSnapshot, description: string): string | null {
  if (description.includes('unreachable')) return null;
  if (state.path.length > 0 && !description.startsWith('Enqueue') && !description.startsWith('Push start')) return 'done';
  if (description.startsWith('Enqueue') || description.startsWith('Push start') || description.startsWith('Initialize')) return 'init';
  if (algorithm === 'bfs') return description.startsWith('Dequeue') ? 'pop' : 'visit';
  if (algorithm === 'dfs') return description.startsWith('Pop') ? 'pop' : 'push';
  return description.startsWith('Relax') ? 'relax' : 'pop';
}

export function activeDpLine(problem: DpProblem, state: DpSnapshot): string | null {
  if (state.phase === 'init') return 'init';
  if (state.phase === 'backtrack' || state.phase === 'done') return 'backtrack';
  if (problem === 'knapsack') return state.dependsOn.length > 1 ? 'take' : 'skip';
  return state.dependsOn.length === 1 ? 'match' : 'mismatch';
}

export const CONSISTENT_HASH_CODE: CodeTemplate = {
  title: 'def route_key(ring, key):',
  useCase: 'Distributed cache / DB shard routing with virtual nodes',
  lines: [
    { id: 'empty', text: 'if not ring: return None  # No servers on ring' },
    { id: 'hash', text: 'angle = fnv1a_hash(key) % 360', blankHint: 'Hash key onto 0..359 ring space' },
    { id: 'bisect', text: 'idx = bisect_left(ring_angles, angle)', blankHint: 'Binary search first clockwise virtual node >= angle' },
    { id: 'wrap', text: 'return ring[0] if idx == len(ring) else ring[idx]  # wrap to 0°', blankHint: 'Wrap around to ring[0] when angle > max node angle' },
  ],
};

export function activeConsistentHashLine(state: ConsistentHashSnapshot, description: string): string | null {
  if (state.ringNodes.length === 0) return 'empty';
  if (description.startsWith('Hash(') || description.startsWith('Hashed') || description.startsWith('Placed')) return 'hash';
  if (description.includes('wrapped')) return 'wrap';
  return 'bisect';
}

export const LRU_CODE: CodeTemplate = {
  title: 'class LRUCache:  # Hash Map + Doubly Linked List',
  useCase: 'O(1) API/CDN hot-object cache with automatic stale eviction',
  lines: [
    { id: 'lookup', text: 'node = self.map.get(key)  # O(1) pointer lookup', blankHint: 'Look up key -> DLL node in hash map' },
    { id: 'miss', text: 'if not node: return -1  # cache miss (or insert new node)', blankHint: 'Return -1 on get miss without reordering DLL' },
    { id: 'promote', text: 'self.dll.move_to_head(node)  # mark Most Recently Used', blankHint: 'Unlink node and attach at MRU head in O(1)' },
    { id: 'evict', text: 'if len(self.map) > cap: del self.map[self.dll.pop_tail().key]', blankHint: 'Evict LRU tail node from both DLL and hash map' },
  ],
};

export function activeLruLine(state: LruSnapshot): string | null {
  if (state.op === 'init' || state.lastOutcome === 'error') return null;
  if (state.lastOutcome === null) return 'lookup';
  if (state.lastOutcome === 'miss') return 'miss';
  if (state.lastOutcome === 'evicted' && state.evictedKey) return 'evict';
  return 'promote';
}

export const RATE_LIMITER_CODE: Readonly<Record<RateLimiterMode, CodeTemplate>> = {
  'token-bucket': {
    title: 'def allow_token_bucket(now):',
    useCase: 'API Gateway burst-tolerant quota (AWS API Gateway / Stripe)',
    lines: [
      { id: 'refill', text: 'tokens = min(cap, tokens + (now - last) * rate)', blankHint: 'Refill tokens by elapsed time capped at bucket capacity' },
      { id: 'allow', text: 'if tokens >= 1: tokens -= 1; return 200  # ALLOW', blankHint: 'Deduct 1 token and allow request when tokens >= 1' },
      { id: 'throttle', text: 'return 429  # THROTTLE (0 tokens consumed)', blankHint: 'Reject with HTTP 429 without consuming any tokens' },
    ],
  },
  'sliding-window': {
    title: 'def allow_sliding_window(now):',
    useCase: 'Strict per-user quota without fixed-window boundary bursts',
    lines: [
      { id: 'prune', text: 'while log and log[0] <= now - window: log.popleft()', blankHint: 'Drop timestamps outside (now - window, now]' },
      { id: 'allow', text: 'if len(log) < limit: log.append(now); return 200', blankHint: 'Record timestamp and allow if active count < limit' },
      { id: 'throttle', text: 'return 429  # THROTTLE (not appended to log)', blankHint: 'Reject with HTTP 429 without polluting the window log' },
    ],
  },
};

export function activeRateLimiterLine(state: RateLimiterSnapshot): string | null {
  if (state.phase === 'init') return null;
  if (state.phase === 'allow') return 'allow';
  if (state.phase === 'throttle') return 'throttle';
  return state.mode === 'token-bucket' ? 'refill' : 'prune';
}

export const SELF_ATTENTION_CODE: CodeTemplate = {
  title: 'def self_attention(X, Wq, Wk, Wv, causal=True):',
  useCase: 'GPT/Llama contextual token mixing inside every Transformer layer',
  lines: [
    { id: 'qkv', text: 'Q, K, V = X @ Wq, X @ Wk, X @ Wv', blankHint: 'Project token embeddings into Query, Key, Value' },
    { id: 'scores', text: 'scores = (Q @ K.T) / math.sqrt(K.shape[-1])', blankHint: 'Scale dot-products by 1 / sqrt(d_k)' },
    { id: 'mask', text: 'if causal: scores = scores.masked_fill(triu_mask, -inf)', blankHint: 'Block future tokens (j > i) before softmax' },
    { id: 'softmax', text: 'weights = softmax(scores, dim=-1)  # rows sum to 1', blankHint: 'Convert attention scores into probability weights' },
    { id: 'output', text: 'return weights @ V  # weighted context vectors', blankHint: 'Mix Value vectors using attention weights' },
  ],
};

export function activeSelfAttentionLine(state: SelfAttentionSnapshot): string | null {
  return state.phase;
}

export const FFN_CODE: CodeTemplate = {
  title: 'def feed_forward(x, W1, b1, W2, b2, act="gelu"):',
  useCase: 'Per-token non-linear feature mixing & knowledge recall in Transformers',
  lines: [
    { id: 'input', text: 'x = layer_norm(token_vec)  # shape (d,)' },
    { id: 'expand', text: 'h = x @ W1.T + b1  # expand d -> 4d', blankHint: 'Project token vector up to 4x hidden dimension' },
    { id: 'activate', text: 'h = F.gelu(h) if act == "gelu" else F.relu(h)', blankHint: 'Apply non-linear gate to suppress irrelevant features' },
    { id: 'project', text: 'return h @ W2.T + b2  # project back 4d -> d', blankHint: 'Compress hidden activations back to model width d' },
  ],
};

export function activeFfnLine(state: FfnSnapshot): string | null {
  return state.phase;
}

export const RESIDUAL_NORM_CODE: CodeTemplate = {
  title: 'def pre_norm_block(x, sublayer, use_skip=True):',
  useCase: 'Stabilize deep Transformers (GPT-2/3/Llama Pre-Norm) & prevent vanishing gradients',
  lines: [
    { id: 'norm', text: 'x_norm = (x - x.mean()) / sqrt(x.var() + 1e-5)', blankHint: 'Normalize each token vector to mean 0, std 1' },
    { id: 'sublayer', text: 'delta = sublayer(x_norm)  # Attn or FFN' },
    { id: 'add', text: 'return (x + delta) if use_skip else delta', blankHint: 'Add original x back as a residual skip highway' },
    { id: 'gradients', text: '# d(x + delta)/dx = 1 + d(delta)/dx  (gradient highway)', blankHint: 'The +1 term prevents gradients from vanishing across layers' },
  ],
};

export function activeResidualNormLine(state: ResidualNormSnapshot): string | null {
  if (state.phase === 'input') return null;
  return state.phase;
}

export const SOFTMAX_CODE: CodeTemplate = {
  title: 'def sample_next_token(logits, T=1.0, top_k=5, top_p=0.9):',
  useCase: 'Final LM head converting hidden states into the next generated token',
  lines: [
    { id: 'temp', text: 'scaled = (logits - logits.max()) / max(T, 0.1)', blankHint: 'Subtract max for stability and divide by temperature' },
    { id: 'topk', text: 'logits = keep_top_k(scaled, k=top_k)  # mask rest -inf', blankHint: 'Zero out tail tokens outside top-k' },
    { id: 'topp', text: 'logits = keep_top_p(logits, p=top_p)  # nucleus set', blankHint: 'Keep smallest token set covering cumulative prob p' },
    { id: 'softmax', text: 'probs = torch.softmax(logits, dim=-1)', blankHint: 'Normalize remaining logits into probabilities summing to 1' },
    { id: 'sample', text: 'return torch.multinomial(probs, num_samples=1)', blankHint: 'Draw next token according to final probability distribution' },
  ],
};

export function activeSoftmaxLine(state: SoftmaxSnapshot): string | null {
  if (state.phase === 'logits') return null;
  return state.phase;
}

export const TRANSFORMER_BLOCK_CODE: CodeTemplate = {
  title: 'class DecoderOnlyLLM(nn.Module):',
  useCase: 'Complete GPT/Llama forward pass wiring all sub-modules together',
  lines: [
    { id: 'embed', text: 'x = tok_emb(ids) + pos_enc(positions)', blankHint: 'Turn token IDs into vectors with position info' },
    { id: 'loop', text: 'for block in self.blocks:  # repeat N layers', blankHint: 'Stack identical Pre-Norm blocks' },
    { id: 'attn', text: '    x = x + block.attn(norm(x), kv_cache)', blankHint: 'Residual Self-Attention with KV cache reuse' },
    { id: 'ffn', text: '    x = x + block.ffn(norm(x))  # d -> 4d -> d', blankHint: 'Residual Feed-Forward MLP per token' },
    { id: 'out', text: 'return sample(lm_head(norm(x)), T, top_k, top_p)', blankHint: 'Project final hidden state to next-token probs' },
  ],
};

export const EMBEDDINGS_CODE: CodeTemplate = {
  title: 'def embed_with_position(text, emb_table):',
  useCase: 'Convert raw user prompt into position-aware input vectors for layer 1',
  lines: [
    { id: 'tokenize', text: 'ids = tokenizer.encode(text)  # text -> vocab IDs', blankHint: 'Split text into token IDs' },
    { id: 'lookup', text: 'tok_emb = emb_table[ids]  # shape (n, d)', blankHint: 'Fetch learned embedding vector per ID' },
    { id: 'position', text: 'pe = sin_cos_pe(positions, d)  # values in [-1, 1]', blankHint: 'Compute alternating sin/cos position wave' },
    { id: 'combine', text: 'return tok_emb + pe  # position-aware inputs', blankHint: 'Add positional encoding to token embeddings' },
  ],
};

export function activeEmbeddingsLine(state: EmbeddingsSnapshot): string | null {
  return state.phase;
}

export const KV_CACHE_CODE: CodeTemplate = {
  title: 'def decode_step(token, cache, use_cache=True):',
  useCase: 'Fast autoregressive LLM token streaming (vLLM / TGI / TensorRT-LLM)',
  lines: [
    { id: 'prefill', text: 'K_all, V_all = proj_kv(prompt)  # initial prefill', blankHint: 'Compute K and V once for all prompt tokens' },
    { id: 'lookup', text: 'if use_cache: k_new, v_new = proj_kv(token)  # 1 token', blankHint: 'Project only the newest token when cache is enabled' },
    { id: 'append', text: '    K_all = cat([cache.K, k_new]); V_all = cat([cache.V, v_new])', blankHint: 'Reuse cached K/V slots and append the new token' },
    { id: 'compute', text: 'else: K_all, V_all = proj_kv(all_tokens)  # recompute all', blankHint: 'Without KV cache, every step recomputes the full history' },
  ],
};

export function activeKvCacheLine(state: KvCacheSnapshot): string | null {
  if (state.phase === 'prefill') return 'prefill';
  if (state.phase === 'lookup') return 'lookup';
  return state.useCache ? 'append' : 'compute';
}

// Line ids match RagPhase, so the view highlights state.phase directly.
export const RAG_CODE: CodeTemplate = {
  title: 'def answer(question, index, k=3, budget=800, rerank=True):',
  useCase: 'Retrieve, rerank, fit the prompt, then answer with a citation',
  lines: [
    { id: 'embed', text: 'q = embed(question)  # same model that embedded the chunks', blankHint: 'Turn the question into a vector' },
    { id: 'score', text: 'scores = [cosine(q, c.vec) for c in index]  # real stores use an ANN index', blankHint: 'Compare the question with every stored chunk' },
    { id: 'retrieve', text: 'hits = top_k(index, scores, k)  # cheap, but can rank a near miss first', blankHint: 'Keep the k nearest chunks' },
    { id: 'rerank', text: 'if rerank: hits = cross_encoder.sort(question, hits)  # slower, reads both texts together', blankHint: 'Reorder the kept chunks by real relevance' },
    { id: 'pack', text: 'context = fit_to_budget(hits, budget)  # skip what does not fit', blankHint: 'Add chunks in order until the token budget is spent' },
    { id: 'answer', text: 'return llm(question, context)  # cite a chunk or say "not found"', blankHint: 'Answer only from the packed chunks' },
  ],
};

// Line ids match ServingPhase, so the view highlights state.phase directly.
export const LLM_SERVING_CODE: CodeTemplate = {
  title: 'def serve(queue, slots=3, continuous=True):',
  useCase: 'Decide at every token step which requests share the GPU',
  lines: [
    { id: 'init', text: 'batch = []' },
    { id: 'loop', text: 'while queue or batch:  # one pass is one tick' },
    { id: 'admit', text: '    if continuous or not batch: batch += queue.take(slots - len(batch))  # real servers also check KV-cache memory', blankHint: 'Let waiting requests in; static only refills an empty batch' },
    { id: 'decode', text: '    model.next_token(batch)  # one token for every request in the batch', blankHint: 'Run one forward pass for the whole batch' },
    { id: 'free', text: '    batch = [r for r in batch if not r.done]  # finished requests leave', blankHint: 'Take finished requests out of the batch' },
    { id: 'done', text: 'return  # every request has its answer' },
  ],
};
