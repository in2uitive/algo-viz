import { useState } from 'react';
import { ConsistentHashingView } from './ConsistentHashingView';
import { LruCacheView } from './LruCacheView';
import { RateLimiterView } from './RateLimiterView';

type SystemDesignModule = 'consistent-hashing' | 'lru-cache' | 'rate-limiter';

const MODULES: readonly { id: SystemDesignModule; label: string; enabled: boolean }[] = [
  { id: 'consistent-hashing', label: 'Consistent Hashing', enabled: true },
  { id: 'lru-cache', label: 'LRU Cache', enabled: true },
  { id: 'rate-limiter', label: 'Rate Limiter', enabled: true },
];

export function SystemDesignView() {
  const [active, setActive] = useState<SystemDesignModule>('consistent-hashing');
  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="System design modules" className="flex flex-wrap gap-2">
        {MODULES.map((mod) => (
          <button key={mod.id} type="button" role="tab" aria-selected={active === mod.id} disabled={!mod.enabled} onClick={() => setActive(mod.id)} className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${active === mod.id ? 'bg-emerald-600 text-white' : 'border border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200 disabled:opacity-45'}`}>
            {mod.label}
          </button>
        ))}
      </div>
      {active === 'consistent-hashing' && <ConsistentHashingView />}
      {active === 'lru-cache' && <LruCacheView />}
      {active === 'rate-limiter' && <RateLimiterView />}
    </div>
  );
}
