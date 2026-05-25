import type { Analytics } from '@/types';

/** Lightweight analytics dashboard rendered from the in-memory job set. */
export function Dashboard({ analytics }: { analytics: Analytics }) {
  const { total, last24h, last7d, byWorkMode, bySite, topCompanies, topSkills, byTag } = analytics;

  return (
    <div className="scroll-area space-y-3 overflow-y-auto p-3">
      <div className="grid grid-cols-3 gap-2">
        <Stat label="Total" value={total} />
        <Stat label="Last 24h" value={last24h} />
        <Stat label="Last 7d" value={last7d} />
      </div>

      <Panel title="Work mode">
        <BarRow data={Object.entries(byWorkMode)} total={total} />
      </Panel>

      <Panel title="By source">
        <BarRow data={Object.entries(bySite)} total={total} />
      </Panel>

      {Object.keys(byTag).length > 0 && (
        <Panel title="AI role tags">
          <div className="flex flex-wrap gap-1">
            {Object.entries(byTag).map(([tag, n]) => (
              <span key={tag} className="chip">{tag} · {n}</span>
            ))}
          </div>
        </Panel>
      )}

      <Panel title="Top companies">
        <ul className="space-y-1 text-sm">
          {topCompanies.map((c) => (
            <li key={c.company} className="flex justify-between">
              <span className="truncate">{c.company}</span>
              <span className="chip">{c.count}</span>
            </li>
          ))}
          {!topCompanies.length && <li className="text-xs text-slate-400">No data yet.</li>}
        </ul>
      </Panel>

      <Panel title="Top skills">
        <div className="flex flex-wrap gap-1">
          {topSkills.map((s) => (
            <span key={s.skill} className="chip">{s.skill} · {s.count}</span>
          ))}
          {!topSkills.length && <span className="text-xs text-slate-400">No data yet.</span>}
        </div>
      </Panel>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="card text-center">
      <div className="text-2xl font-bold text-brand-600 dark:text-brand-400">{value}</div>
      <div className="text-xs text-slate-500">{label}</div>
    </div>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="card">
      <h3 className="mb-2 text-xs font-semibold uppercase text-slate-400">{title}</h3>
      {children}
    </div>
  );
}

function BarRow({ data, total }: { data: Array<[string, number]>; total: number }) {
  return (
    <div className="space-y-1.5">
      {data
        .filter(([, n]) => n > 0)
        .sort((a, b) => b[1] - a[1])
        .map(([label, n]) => (
          <div key={label}>
            <div className="flex justify-between text-xs">
              <span className="capitalize">{label}</span>
              <span>{n}</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
              <div className="h-full bg-brand-500" style={{ width: `${total ? (n / total) * 100 : 0}%` }} />
            </div>
          </div>
        ))}
    </div>
  );
}
