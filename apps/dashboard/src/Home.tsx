import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Allowance } from './Allowance.tsx';
import { BurnChart, ShareBars, StackedBars, type Series } from './charts.tsx';
import {
  accountColor, ago, call, compact, daysBetween, describeAudit, formatDateTime, formatDuration, isOutdated, isUnlabeled, pct, personColors, sessionRowKey, until, usd,
  type AdminAlert, type Analytics as A, type AuditEvent, type Flag, type Overview, type SessionsResponse,
} from './lib.ts';
import { Chips, EffortBadge, Kpi, Loading, Pill, Th } from './ui.tsx';

export type Go = (route: string) => void;

type SessionTab = 'recent' | 'xhigh' | 'cost' | 'outside';

type HomeUsageProps = {
  data: Overview; a: A; range: string; teamId: string; accountId: string;
  go: Go;
};

export function Home({ data, a, teamId, accountId, alerts, alertCount, alertError, onInvite, usageLoading, go, reload }: {
  data: Overview; a: A | null; teamId: string; accountId: string;
  alerts: AdminAlert[]; alertCount: number | null; alertError: boolean;
  onInvite: () => void; usageLoading: ReactNode; go: Go; reload: () => void;
}) {
  const critical = alerts.find((alert) => alert.severity === 'critical');
  const team = data.teams.find((t) => String(t.id) === teamId)?.name
    ?? (data.viewer.role === 'superadmin' ? 'All teams' : data.teams.length === 1 ? data.teams[0].name : 'All my teams');

  return (
    <div className="space-y-8 sm:space-y-10">
      <section aria-labelledby="allowance-heading">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
          <div className="min-w-0">
            <h1 id="allowance-heading" className="wrap-break-word text-2xl font-semibold tracking-[-0.02em]">Claude account allowance</h1>
            <p className="mt-1 text-sm text-muted">{team}</p>
          </div>
          {critical && <a href="#/alerts" className="inline-flex min-h-8 items-center text-sm font-medium text-limit underline underline-offset-4">View critical alert</a>}
        </div>
        <Allowance key={accountId} data={data} accountId={accountId} teamId={teamId} />
      </section>

      {data.people.length === 0 && (
        <section className="rounded-xl border border-rule bg-card p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="max-w-[60ch]">
              <h2 className="text-xl font-semibold">No teammates enrolled yet</h2>
              <p className="mt-1 text-sm text-muted">
                Send an invite link to your first teammate. Once they start a Claude Code session, allowance gauges, sessions, effort levels and repository activity will appear here.
              </p>
            </div>
            <button type="button" onClick={onInvite} className="whitespace-nowrap rounded-md bg-ink px-4 py-2 text-sm font-medium text-paper">
              Invite teammate
            </button>
          </div>
        </section>
      )}

      <section aria-labelledby="follow-ups-heading">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-rule pb-2">
          <h2 id="follow-ups-heading" className="text-lg font-semibold">Alerts and follow-ups</h2>
          {alertCount !== null && alertCount > 0 && <a href="#/alerts" className="min-h-8 content-center text-sm font-medium underline underline-offset-4">View alerts</a>}
        </header>
        <div className="min-h-12 py-3 text-sm">
          {alertError ? <Loading label="Loading alerts…" error="Could not refresh alerts." retry={reload} /> : alertCount === null ? (
            <p role="status" className="w-36 rounded bg-band text-muted motion-safe:animate-pulse"><span className="sr-only">Loading alerts…</span><span aria-hidden="true">&nbsp;</span></p>
          ) : alertCount === 0 ? <p className="text-muted">No open alerts</p> : (
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <p className="font-semibold">{alertCount.toLocaleString()} open {alertCount === 1 ? 'alert' : 'alerts'}</p>
              {critical && <p className="min-w-0 wrap-break-word text-muted">{critical.title}</p>}
            </div>
          )}
        </div>
        {a ? <FollowUps data={data} a={a} go={go} reload={reload} /> : usageLoading}
      </section>

      <RecentSessions data={data} teamId={teamId} />
    </div>
  );
}

function RecentSessions({ data, teamId }: { data: Overview; teamId: string }) {
  const [sessions, setSessions] = useState<SessionsResponse['sessions'] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const tz = data.policy.data.displayTimezone;
  useEffect(() => {
    let active = true;
    const team = teamId ? `&teamId=${encodeURIComponent(teamId)}` : '';
    call<SessionsResponse>(`/api/dashboard/sessions?range=7d&sort=recent&limit=3${team}`).catch(() => null).then((r) => {
      if (!active) return;
      setFailed(r?.status !== 200 || !r.data);
      if (r?.status === 200 && r.data) setSessions(r.data.sessions);
    });
    return () => { active = false; };
  }, [data, teamId, attempt]);

  return (
    <section aria-labelledby="recent-sessions-heading">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-rule pb-2">
        <div>
          <h2 id="recent-sessions-heading" className="text-lg font-semibold">Recent sessions</h2>
          <p className="text-xs text-muted">Last 7 days</p>
        </div>
        <a href="#/dashboard?view=usage&range=7d" onClick={() => window.scrollTo(0, 0)} className="min-h-8 content-center text-sm font-medium underline underline-offset-4">View sessions</a>
      </header>
      {failed ? <div className="py-3"><Loading label="Loading sessions…" error="Could not refresh recent sessions." retry={() => { setFailed(false); setAttempt((n) => n + 1); }} /></div>
        : sessions === null ? (
          <div role="status" className="divide-y divide-rule">
            <span className="sr-only">Loading recent sessions…</span>
            {[0, 1, 2].map((row) => <div key={row} className="py-4" aria-hidden="true"><div className="h-4 max-w-60 rounded bg-band motion-safe:animate-pulse" /></div>)}
          </div>
        ) : sessions.length === 0 ? <p className="py-4 text-sm text-muted">No sessions recorded in the last 7 days.</p> : (
          <ul className="divide-y divide-rule text-sm" role="list">
            {sessions.map((session) => (
              <li key={sessionRowKey(session)} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)_minmax(0,1.35fr)_5.5rem]">
                {session.personId ? <a href={`#/people/${session.personId}`} className="min-w-0 wrap-break-word font-medium hover:underline">{session.personName}</a>
                  : <span className="min-w-0 wrap-break-word font-medium">{session.personName}</span>}
                <time dateTime={session.startedAt} className="text-xs text-muted">{formatDateTime(session.startedAt, tz)}</time>
                <span className="min-w-0 truncate text-xs text-muted" title={session.repo ?? undefined}>{session.repo ?? 'No repository'}</span>
                <span className="justify-self-end sm:justify-self-start"><EffortBadge effort={session.maxEffort} /></span>
              </li>
            ))}
          </ul>
        )}
    </section>
  );
}

export function HomeUsage({ data, a, range, teamId, accountId, go }: HomeUsageProps) {
  const tz = data.policy.data.displayTimezone;
  const color = personColors(a.people.map((p) => p.pid));
  const [recent, setRecent] = useState<AuditEvent[] | null>(null);
  const [sessionTab, setSessionTab] = useState<SessionTab>('recent');
  const [sessionsData, setSessionsData] = useState<SessionsResponse | null>(null);

  const teamQs = teamId ? `&teamId=${encodeURIComponent(teamId)}` : '';
  const sessionQs = teamQs + (accountId ? `&accountId=${encodeURIComponent(accountId)}` : ''); // account picks the window

  useEffect(() => {
    call<{ events: AuditEvent[] }>(`/api/dashboard/audit?limit=30${teamQs}`).then((r) => {
      const raw = (r.data?.events ?? []).filter((e) => e.action !== 'auth.login');
      // Deduplicate consecutive 0-commit sync heartbeats so real events stay visible.
      const deduped: AuditEvent[] = [];
      let seenZeroSync = false;
      for (const ev of raw) {
        const isZeroSync = ev.action === 'git.sync' &&
          ((ev.details?.github?.commits ?? 0) === 0) &&
          ((ev.details?.gitlab?.commits ?? ev.details?.commits ?? 0) === 0);
        if (isZeroSync) {
          if (seenZeroSync) continue;
          seenZeroSync = true;
        }
        deduped.push(ev);
        if (deduped.length >= 8) break;
      }
      setRecent(deduped);
    });
  }, [data, teamQs]);

  useEffect(() => {
    const sort = sessionTab === 'cost' ? 'cost' : sessionTab === 'xhigh' ? 'effort' : 'recent';
    const eff = sessionTab === 'xhigh' ? '&effort=xhigh' : '';
    call<SessionsResponse>(`/api/dashboard/sessions?range=${encodeURIComponent(range)}&sort=${sort}&limit=25${eff}${sessionQs}`)
      .then((r) => { if (r.status === 200) setSessionsData(r.data); });
  }, [range, sessionTab, sessionQs, data]);

  const live = data.installations.filter((d) => !d.revoked);
  const active = a.people.filter((p) => p.requests > 0).length;
  const total = a.people.reduce((s, p) => s + p.cost, 0);
  const totalSessions = a.people.reduce((s, p) => s + p.sessions, 0);
  const xhighEffort = a.efforts?.find((e) => e.effort === 'xhigh');
  const days = daysBetween(a.range.start, a.range.end, a.timezone);

  const start = Date.parse(a.range.start) / 1000, end = Date.parse(a.range.end) / 1000;
  const line = (key: string, account: number | null) => a.burn.filter((x) => x.meterKey === key && x.accountId === account)
    .flatMap((b) => [[Math.max(start, b.t0), b.pct], [Math.max(start, b.t1), b.pct]] as [number, number][]).sort((x, y) => x[0] - y[0]);
  const series: Series[] = a.people.filter((p) => p.requests > 0).map((p) => ({
    id: String(p.pid), label: p.name, color: color(p.pid), values: days.map((d) => a.daily.find((x) => x.day === d && x.pid === p.pid)?.cost ?? 0),
  }));
  const rangeLabel = a.range.label ?? RANGE_NOTE[a.range.key] ?? 'Selected range';
  const burnMeterKey = range === 'five_hour' ? 'five_hour' : 'seven_day';
  // One line per account: accounts have separate allowances, so their readings never join into one series.
  const burnAccounts = [...new Set(a.burn.filter((b) => b.meterKey === burnMeterKey).map((b) => b.accountId))];
  const burnLines = burnAccounts.map((id) => {
    const i = data.accounts.findIndex((c) => c.id === id);
    return {
      id: String(id), label: burnAccounts.length > 1 ? data.accounts[i]?.label ?? 'Unattributed' : burnMeterKey === 'five_hour' ? '5-hour' : 'Weekly',
      color: burnAccounts.length > 1 ? accountColor(i) : 'var(--fill)', points: line(burnMeterKey, id), width: 2.5,
    };
  });

  const visibleSessions = useMemo(() => {
    const list = sessionsData?.sessions ?? [];
    if (sessionTab === 'outside') return list.filter((s) => s.repoClass === 'outside' || s.repoClass === 'none').slice(0, 10);
    return list.slice(0, 10);
  }, [sessionsData, sessionTab]);

  return (
    <>
      {/* Range-synced KPI strip */}
      <section aria-label="Window summary">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-medium text-muted">
            Showing breakdown for <strong className="text-ink">{rangeLabel}</strong>
          </p>
          {(a.guard?.blocked ?? 0) > 0 && (
            <Pill tone="bad">{a.guard!.blocked} outside-work attempt{a.guard!.blocked === 1 ? '' : 's'} blocked</Pill>
          )}
        </div>
        <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-4">
          <Kpi label="People active" value={active} foot={`of ${data.people.length} enrolled, ${live.length} live devices`} />
          <Kpi
            label="Sessions"
            value={compact(totalSessions)}
            pill={sessionsData?.summary.unhookedSessions ? <Pill tone="bad">{sessionsData.summary.unhookedSessions} hooks off</Pill> : undefined}
            foot={rangeLabel}
          />
          <Kpi label="API-price value" value={usd(total)} foot="Estimate from Claude Code, not a bill" />
          <Kpi
            label="xhigh effort"
            value={xhighEffort ? compact(xhighEffort.requests) : '0'}
            pill={xhighEffort && xhighEffort.requests > 0 ? <Pill tone="bad">{usd(xhighEffort.cost)}</Pill> : <Pill tone="neutral">none</Pill>}
            foot={xhighEffort && xhighEffort.sessions > 0 ? `Across ${xhighEffort.sessions} session${xhighEffort.sessions === 1 ? '' : 's'}` : 'No xhigh requests in this window'}
          />
        </div>
      </section>

      {/* Recent & high-effort sessions ledger: answers WHO used xhigh, WHEN, WHERE, and FOR HOW LONG */}
      <section aria-labelledby="sessions-heading" className="min-w-0">
        <header className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-ink pb-2">
          <div>
            <h2 id="sessions-heading" className="text-lg font-semibold">Recent & high-effort sessions</h2>
            <p className="text-sm text-muted">When each session ran, how long it lasted, repository, model effort and plugin hook status ({rangeLabel}).</p>
          </div>
          <Chips
            label="Session view"
            value={sessionTab}
            onChange={setSessionTab}
            options={[
              ['recent', 'Recent'],
              ['xhigh', 'xhigh effort', sessionsData?.summary.xhighSessions],
              ['cost', 'Highest cost'],
              ['outside', 'Outside work', sessionsData?.summary.outsideSessions],
            ]}
          />
        </header>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-rule">
              <tr>
                <Th>Person</Th>
                <Th>Started</Th>
                <Th>Duration</Th>
                <Th>Repository</Th>
                <Th>Effort & model</Th>
                <Th right>Req</Th>
                <Th right>Cost</Th>
                <Th>Hooks</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rule">
              {visibleSessions.map((s) => (
                <tr key={sessionRowKey(s)} className="hover:bg-band/40">
                  <td className="whitespace-nowrap px-3 py-2.5">
                    {s.personId ? (
                      <button type="button" onClick={() => go(`/people/${s.personId}`)} className="inline-flex items-center gap-2 font-medium hover:underline">
                        <span className="h-2 w-2 rounded-[2px]" style={{ background: color(s.personId) }} aria-hidden />
                        {s.personName}
                      </button>
                    ) : <span className="font-medium">{s.personName}</span>}
                    <span className="block text-xs text-muted">{s.deviceName}{s.teamName ? ` · ${s.teamName}` : ''}</span>
                  </td>
                  <td className="whitespace-nowrap px-3 text-muted">{formatDateTime(s.startedAt, tz)}</td>
                  <td className="whitespace-nowrap px-3 tabular-nums">
                    {formatDuration(s.activeCliSec > 0 ? s.activeCliSec : s.spanSec)}
                    {s.spanSec > 0 && s.activeCliSec > 0 && <span className="block text-xs text-muted">span {formatDuration(s.spanSec)}</span>}
                  </td>
                  <td className="px-3">
                    <div className="flex items-center gap-1.5">
                      <span className="max-w-[220px] truncate font-mono text-xs" title={s.repo ?? undefined}>{s.repo ?? 'No repository'}</span>
                      {s.repoClass === 'outside' && data.policy.data.workNamespaces.length > 0 && <Pill tone="warn">outside</Pill>}
                      {s.guardBlocked > 0 && <Pill tone="bad">{s.guardBlocked} blocked</Pill>}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-3">
                    <div className="flex items-center gap-1.5">
                      <EffortBadge effort={s.maxEffort} />
                      <span className="font-mono text-xs text-muted">{s.topModel.replace(/^claude-/, '')}</span>
                    </div>
                  </td>
                  <td className="px-3 text-right tabular-nums">{s.requests.toLocaleString()}</td>
                  <td className="px-3 text-right font-medium tabular-nums">{usd(s.costUsd)}</td>
                  <td className="px-3">
                    {s.hooksActive ? <Pill tone="good">Active</Pill> : <Pill tone="bad">Unbound</Pill>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!visibleSessions.length && (
            <p className="py-6 text-center text-sm text-muted">
              {sessionTab === 'xhigh' ? 'No xhigh-effort sessions in this window.' : sessionTab === 'outside' ? 'No outside-work sessions in this window.' : 'No sessions recorded in this window.'}
            </p>
          )}
        </div>
      </section>

        <section aria-labelledby="who" className="min-w-0">
          <header className="mb-4 flex items-baseline justify-between gap-3 border-b border-ink pb-2">
            <h2 id="who" className="text-lg font-semibold">Estimated API cost by person</h2>
            <button className="text-sm text-muted hover:text-ink" onClick={() => go('/people')}>All people</button>
          </header>
          {total > 0 ? (
            <>
              <ShareBars rows={a.people.filter((p) => p.cost > 0).sort((x, y) => y.cost - x.cost).slice(0, 6).map((p) => ({
                id: p.pid, label: p.name, color: color(p.pid), value: p.cost, note: `${pct(p.cost, total)}%`,
                onClick: p.isPerson ? () => go(`/people/${p.pid}`) : undefined,
              }))} />
              {days.length > 1 && (
                <div className="mt-6">
                  <StackedBars label="Daily work by person" days={days} series={series} format={usd} height={150} />
                </div>
              )}
            </>
          ) : <p className="text-sm text-muted">No measured work in this window yet.</p>}
        </section>

      <div className="grid gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section aria-labelledby="burn" className="min-w-0">
          <header className="mb-4 border-b border-ink pb-2">
            <h2 id="burn" className="text-lg font-semibold">
              {burnMeterKey === 'five_hour' ? '5-hour allowance over time' : 'Weekly allowance over time'}
            </h2>
          </header>
          {burnLines.length ? (
            <BurnChart start={start} end={end} tz={a.timezone} pace={(range === 'window' || range === 'five_hour') && burnLines.length === 1} height={200} lines={burnLines} />
          ) : <p className="text-sm text-muted">No allowance readings in this range.</p>}
        </section>
        <section aria-labelledby="recent">
          <header className="mb-2 flex items-baseline justify-between gap-3 border-b border-ink pb-2">
            <h2 id="recent" className="text-lg font-semibold">What happened recently</h2>
            <button className="text-sm text-muted hover:text-ink" onClick={() => go('/audit')}>Audit log</button>
          </header>
          {recent === null ? <p className="text-sm text-muted">Loading…</p> : recent.length ? (
            <ul className="divide-y divide-rule">
              {recent.map((e) => (
                <li key={e.id} className="flex items-baseline justify-between gap-3 py-2 text-sm">
                  <span className={e.action.endsWith('failed') || e.action === 'guard.blocked' ? 'text-limit' : ''}>{describeAudit(e)}</span>
                  <span className="shrink-0 text-xs text-muted">{ago(e.at)}</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted">Nothing yet.</p>}
        </section>
      </div>
    </>
  );
}

function FollowUps({ data, a, go, reload }: Pick<HomeUsageProps, 'data' | 'a' | 'go'> & { reload: () => void }) {
  const shared = new Set<string>();
  const open = a.flags.filter((f) => !f.review).filter((f) => {
    const fp = f.key.match(/:shared-(.+)$/)?.[1];
    if (!fp) return true;
    if (shared.has(fp)) return false;
    shared.add(fp);
    return true;
  });

  const tasks = suggest(data, a);

  return (
    <div className="divide-y divide-rule border-t border-rule">
      <details>
        <summary className="min-h-11 cursor-pointer content-center text-sm font-medium hover:underline">
          Usage flags <span className="ml-1.5 font-normal text-muted">{open.length}</span>
        </summary>
        <p className="mb-1 text-xs text-muted">Last 7 days</p>
        {open.length ? (
          <ol className="divide-y divide-rule">
            {open.slice(0, 6).map((f) => <FlagItem key={f.key} f={f} go={go} reload={reload} compact />)}
          </ol>
        ) : <p className="pb-3 text-sm text-muted">No flags cross your thresholds in this range.</p>}
        {open.length > 6 && <a href="#/people" className="mb-3 inline-flex min-h-8 items-center text-sm underline">View flags by person</a>}
      </details>
      {tasks.length > 0 && (
        <details>
          <summary className="min-h-11 cursor-pointer content-center text-sm font-medium hover:underline">
            Setup tasks <span className="ml-1.5 font-normal text-muted">{tasks.length}</span>
          </summary>
          <ul className="divide-y divide-rule">
            {tasks.map((task) => (
              <li key={task.title}>
                <a href={`#${task.route}`} className="block py-2.5 text-sm">
                  <span className="font-medium underline underline-offset-4">{task.title}</span>
                  <span className="mt-0.5 block text-xs text-muted">{task.detail}</span>
                </a>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

const RANGE_NOTE: Record<string, string> = { five_hour: 'current 5h window', window: 'this allowance week', '7d': 'last 7 days', '30d': 'last 30 days' };

function suggest(data: Overview, a: A) {
  const out: { title: string; detail: string; route: string }[] = [];
  const live = data.installations.filter((d) => !d.revoked);
  if (!data.people.length) out.push({ title: 'Invite your first teammate', detail: 'They join with a link; nothing to set up on their side.', route: '/people' });
  for (const p of data.people.filter((p) => !p.openInvite && !data.installations.some((d) => d.personId === p.id))) {
    out.push({ title: `Send ${p.name} a link`, detail: 'No device and no open invite.', route: '/people' });
  }
  for (const p of data.people.filter((p) => p.openInvite && Date.parse(p.openInvite.expiresAt) - Date.now() < 24 * 3600_000)) {
    out.push({ title: `${p.name}'s link expires in ${until(Date.parse(p.openInvite!.expiresAt) / 1000)}`, detail: `${p.openInvite!.uses} of ${p.openInvite!.maxUses} devices joined so far.`, route: '/people' });
  }
  const old = live.filter((d) => isOutdated(d.clientVersion, data.latestPluginVersion)).length;
  if (old) out.push({ title: `${old} device${old > 1 ? 's need' : ' needs'} a plugin update`, detail: `Running a deprecated plugin version. Latest is v${data.latestPluginVersion}; open Devices for the GitLab-to-GitHub update command.`, route: '/devices' });
  if (data.viewer.role === 'superadmin') {
    if (!data.policy.data.workNamespaces.length) out.push({ title: 'List your work repositories', detail: 'Needed to split work from outside repos and enable blocking.', route: '/settings' });
    if (!a.git.gitlabConfigured) out.push({ title: 'Connect GitLab or GitHub', detail: 'Count every commit, not only the ones Claude made.', route: '/git' });
    if (!data.meters.length) out.push({ title: 'No allowance reading yet', detail: 'Enter one by hand, or wait for a teammate to use Claude Code.', route: '/settings' });
  }
  const unnamed = data.accounts.filter((c) => c.id !== null && isUnlabeled(c.label)).length;
  if (unnamed) out.unshift({ title: `${unnamed} Claude account${unnamed > 1 ? 's need' : ' needs'} a name`, detail: 'A device started using an account nobody set up. Name it and pick its owner team.', route: '/accounts' });
  if (a.git.unmappedAuthors.length) out.push({ title: `${a.git.unmappedAuthors.length} commit emails aren't matched`, detail: 'Map them to teammates on the Git page so their commits count.', route: '/git' });
  return out.slice(0, 5);
}

/** A flag with its evidence and review action (no one-sided border stripe). */
export function FlagItem({ f, n, go, reload, compact: small = false, onPersonPage = false }: { f: Flag; n?: number; go: Go; reload: () => void; compact?: boolean; onPersonPage?: boolean }) {
  const [reviewing, setReviewing] = useState(false);
  const [note, setNote] = useState('');
  return (
    <li className="py-3">
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
          {n !== undefined && <span className="text-muted">{n}</span>}
          <Pill tone={f.review ? 'neutral' : f.severity === 'alert' ? 'bad' : 'warn'}>
            {f.review ? 'Reviewed' : f.severity === 'alert' ? 'Alert' : 'Watch'}
          </Pill>
          <span>{f.title}</span>
          {!onPersonPage && (
            <span className="text-xs font-normal">
              {f.pid > 0 ? <button className="text-muted underline hover:text-ink" onClick={() => go(`/people/${f.pid}`)}>{f.person}</button> : <span className="text-muted">{f.person}</span>}
            </span>
          )}
        </p>
        {!small && <p className="mt-1 text-sm">{f.evidence}</p>}
        <p className="mt-1 text-xs text-muted">{small ? f.evidence : `Keep in mind: ${f.caveat}`}</p>
        {f.review ? (
          <p className="mt-1.5 text-xs text-muted">Reviewed {ago(f.review.at)}{f.review.note ? `: "${f.review.note}"` : ''}</p>
        ) : reviewing ? (
          <form className="mt-2 flex flex-wrap gap-2" onSubmit={async (e) => {
            e.preventDefault();
            await call('/api/dashboard/flags/review', 'POST', { key: f.key, note });
            setReviewing(false); reload();
          }}>
            <input autoFocus aria-label="Review note" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. talked to them, expected" className="min-w-0 flex-1 rounded-md border border-rule bg-paper px-2.5 py-1 text-sm" />
            <button className="rounded-md bg-ink px-2.5 py-1 text-xs font-medium text-paper">Mark reviewed</button>
            <button type="button" className="text-xs text-muted" onClick={() => setReviewing(false)}>Cancel</button>
          </form>
        ) : (
          <div className="mt-2 flex gap-2">
            {f.pid > 0 && !onPersonPage && <button className="rounded-md border border-rule px-2.5 py-1 text-xs hover:bg-band" onClick={() => go(`/people/${f.pid}`)}>Inspect person</button>}
            <button className="rounded-md border border-rule px-2.5 py-1 text-xs hover:bg-band" onClick={() => setReviewing(true)}>Mark reviewed</button>
          </div>
        )}
      </div>
    </li>
  );
}
