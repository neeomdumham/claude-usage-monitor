import { useCallback, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { AccountsPage } from './Accounts.tsx';
import { AlertsPage } from './Alerts.tsx';
import { AuditPage, DevicesPage, ModelsPage, PeoplePage } from './Admin.tsx';
import { Activity, Git, Repositories } from './Analytics.tsx';
import { CaptureSettings, ContentPage, RecentCommits } from './Content.tsx';
import { FlagItem, Home, HomeUsage } from './Home.tsx';
import {
  pluginMigrateCommand, PluginRepositoryContext, PLUGIN_UPDATE_CMD,
  ago, call, inviteLink, isOutdated, lastSeen, personColors, personStatus, until,
  type AccountCard, type AdminAlert, type AlertKind, type Analytics as AData, type GuardMode, type Meter as M, type Overview, type PolicyData,
} from './lib.ts';
import { Meter } from './Meter.tsx';
import { Copy, GitEmails, InviteModal, PersonName, type Invite } from './People.tsx';
import { Profile } from './Profile.tsx';
import { ReportsPage } from './Reports.tsx';
import { TeamDetail, TeamsPage } from './Teams.tsx';
import { AlertBanner, Avatar, Card, Loading, PageHead, Pill } from './ui.tsx';

const RANGES: [string, string][] = [
  ['five_hour', 'Current 5h'],
  ['window', 'This allowance week'],
  ['7d', 'Last 7 days'],
  ['30d', 'Last 30 days'],
];

type NavGroup = {
  section?: string;
  items: { href: string; label: string; icon: ReactNode; superadminOnly?: boolean; contentGate?: boolean }[];
};

const NAV: NavGroup[] = [
  { items: [{ href: '/dashboard', label: 'Dashboard', icon: <path d="M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z" /> }] },
  {
    section: 'Team',
    items: [
      { href: '/people', label: 'People', icon: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6" /></> },
      { href: '/devices', label: 'Devices', icon: <><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></> },
      { href: '/accounts', label: 'Claude accounts', icon: <><rect x="3" y="6" width="18" height="13" rx="2" /><path d="M3 10h18M7 15h4" /></> },
      { href: '/teams', label: 'Teams & Admins', superadminOnly: true, icon: <><path d="M12 3 4 7v6c0 5 3.4 7.7 8 9 4.6-1.3 8-4 8-9V7l-8-4Z" /><path d="M9.5 12.5 11 14l3.5-3.5" /></> },
    ],
  },
  {
    section: 'Usage',
    items: [
      { href: '/repositories', label: 'Repositories', icon: <path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 19V5M8 7h7" /> },
      { href: '/activity', label: 'Activity', icon: <path d="M3 12h4l3-8 4 16 3-8h4" /> },
      { href: '/git', label: 'Git', icon: <><circle cx="6" cy="6" r="2.5" /><circle cx="6" cy="18" r="2.5" /><circle cx="18" cy="9" r="2.5" /><path d="M6 8.5v7M18 11.5c0 4-6 3-10 5" /></> },
      { href: '/models', label: 'Models & cost', icon: <path d="M12 2v20M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" /> },
      { href: '/reports', label: 'Reports', icon: <path d="M5 3h10l4 4v14H5zM14 3v5h5M8 17v-3M12 17v-5M16 17v-2" /> },
      { href: '/content', label: 'Captured content', contentGate: true, icon: <path d="M8 9l-4 3 4 3M16 9l4 3-4 3M13.5 5l-3 14" /> },
    ],
  },
  {
    section: 'System',
    items: [
      { href: '/alerts', label: 'Alerts', icon: <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0" /> },
      { href: '/audit', label: 'Audit log', icon: <path d="M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7" /> },
      { href: '/settings', label: 'Settings', superadminOnly: true, icon: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-2.7 1.1V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-2.7-1.1l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.6 1.6 0 0 0 3.6 15H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.1-2.7l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.6 1.6 0 0 0 9.7 4.4V4a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 2.7 1.1l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0 1.1 2.7H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z" /></> },
    ],
  },
];

function readRoute() {
  const raw = window.location.hash.replace(/^#/, '') || '/dashboard';
  const [path, query = ''] = raw.split('?');
  return { path: path.startsWith('/') ? path : '/dashboard', query: Object.fromEntries(new URLSearchParams(query)) };
}

export function App() {
  const [overview, setOverview] = useState<{ teamId: string; data: Overview; at: number } | null>(null);
  const [analytics, setAnalytics] = useState<{ scope: string; data: AData } | null>(null);
  const [alertList, setAlertList] = useState<{ teamId: string; alerts: AdminAlert[]; unacknowledgedCount: number } | null>(null);
  const [alertsError, setAlertsError] = useState<string | null>(null);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);
  const [authed, setAuthed] = useState<boolean | null>(null);
  const loadId = useRef(0);
  const currentLoad = useRef<(() => Promise<void>) | null>(null);
  const [route, setRoute] = useState(readRoute);
  const path = route.path;
  const section = '/' + path.split('/')[1];
  const isReportPage = section === '/reports';
  const dashboardSection = section === '/dashboard' || section === '/';
  const dashboardUsage = dashboardSection && route.query.view === 'usage';
  const dashboardHome = dashboardSection && !dashboardUsage;
  const [range, setRange] = useState(() => dashboardUsage && RANGES.some(([key]) => key === route.query.range) ? route.query.range : 'window');
  // Team and account filters live in the URL (#/people?team=2&account=5): a reload or a shared link keeps the view.
  const [scope, setScope] = useState(() => { const q = readRoute().query; return { team: q.team ?? '', account: q.account ?? '' }; });
  const teamId = scope.team, accountId = scope.account;
  const analyticsRange = dashboardHome ? '7d' : range;
  const analyticsAccountId = dashboardHome ? '' : accountId;
  const analyticsScope = JSON.stringify([teamId, analyticsAccountId, dashboardHome]);
  const activeOverview = overview?.teamId === teamId ? overview : null;
  const an = analytics?.scope === analyticsScope ? analytics.data : null;
  const activeAlerts = alertList?.teamId === teamId ? alertList : null;
  const alerts = activeAlerts?.alerts ?? [];
  const alertCount = activeAlerts?.unacknowledgedCount ?? null;
  const setTeamId = useCallback((team: string) => setScope({ team, account: '' }), []); // accounts differ per team
  const setAccountId = (account: string) => setScope((s) => ({ ...s, account }));
  const [navOpen, setNavOpen] = useState(false);
  const [quickInviteOpen, setQuickInviteOpen] = useState(false);
  const [quickInvite, setQuickInvite] = useState<Invite | null>(null);
  const [, tick] = useState(0);
  const go = useCallback((r: string) => { window.location.hash = r; setNavOpen(false); window.scrollTo(0, 0); }, []);

  const clearSession = useCallback(() => {
    loadId.current++;
    setAuthed(false);
    setOverview(null);
    setAnalytics(null);
    setAlertList(null);
    setAlertsError(null);
    setQuickInviteOpen(false);
    setQuickInvite(null);
    setNavOpen(false);
  }, []);

  const fetchDashboard = useCallback(async () => {
    const id = ++loadId.current;
    setOverviewError(null);
    setAnalyticsError(null);
    const tq = teamId ? `&teamId=${encodeURIComponent(teamId)}` : '';
    const tqFirst = teamId ? `?teamId=${encodeURIComponent(teamId)}` : '';
    const aq = analyticsAccountId ? `&accountId=${encodeURIComponent(analyticsAccountId)}` : ''; // which account's window and burn line
    const overviewResult = await call<Overview>(`/api/dashboard/overview?includeRanking=false${tq}`, 'GET', undefined, AbortSignal.timeout(15_000)).catch(() => null);
    if (id !== loadId.current) return;
    if (overviewResult?.status === 401) return clearSession();
    if (overviewResult?.status !== 200 || !overviewResult.data) return setOverviewError(teamId);
    setOverview({ teamId, data: overviewResult.data, at: Date.now() });
    setAuthed(true);

    await Promise.all([
      !isReportPage && call<AData>(`/api/dashboard/analytics?range=${encodeURIComponent(analyticsRange)}${tq}${aq}`, 'GET', undefined, AbortSignal.timeout(25_000)).catch(() => null).then((r) => {
        if (id !== loadId.current) return;
        if (r?.status !== 200 || !r.data) return setAnalyticsError(analyticsScope);
        setAnalytics({ scope: analyticsScope, data: r.data });
      }),
      call<{ alerts: AdminAlert[]; unacknowledgedCount: number }>(`/api/dashboard/alerts${tqFirst}`, 'GET', undefined, AbortSignal.timeout(25_000)).catch(() => null).then((r) => {
        if (id !== loadId.current) return;
        if (r?.status !== 200 || !r.data) return setAlertsError(teamId);
        setAlertsError(null);
        setAlertList({ teamId, ...r.data });
      }),
    ]);
  }, [analyticsRange, teamId, analyticsAccountId, analyticsScope, clearSession, isReportPage]);
  const load = useCallback(() => currentLoad.current?.(), []);

  useEffect(() => {
    const onHash = () => {
      const r = readRoute();
      setRoute(r);
      if (r.query.view === 'usage' && RANGES.some(([key]) => key === r.query.range)) setRange(r.query.range);
      // A link that carries a filter adopts it; plain in-app links keep the current one.
      if (r.query.team !== undefined || r.query.account !== undefined) setScope({ team: r.query.team ?? '', account: r.query.account ?? '' });
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  useEffect(() => {
    const q = new URLSearchParams(route.query);
    if (scope.team) q.set('team', scope.team); else q.delete('team');
    if (scope.account) q.set('account', scope.account); else q.delete('account');
    if (dashboardUsage) q.set('range', range);
    const qs = q.toString();
    const next = `#${route.path}${qs ? `?${qs}` : ''}`;
    if (next !== window.location.hash) history.replaceState(null, '', next);
  }, [route, scope, dashboardUsage, range]);
  useEffect(() => {
    currentLoad.current = fetchDashboard;
    fetchDashboard();
    return () => {
      currentLoad.current = null;
      loadId.current++;
    };
  }, [fetchDashboard]);
  useEffect(() => {
    if (authed !== true) return;
    const poll = setInterval(fetchDashboard, 60_000);
    const clock = setInterval(() => tick((n) => n + 1), 30_000);
    return () => { clearInterval(poll); clearInterval(clock); };
  }, [authed, fetchDashboard]);

  if (authed === false) return <Login onDone={() => { setAuthed(true); void load(); }} />;
  if (!activeOverview) return <div className="px-8 py-16"><Loading label="Loading dashboard…" error={overviewError === teamId ? 'Could not load the dashboard.' : undefined} retry={load} /></div>;

  const { data, at } = activeOverview;
  const viewer = data.viewer;
  const isSuper = viewer.role === 'superadmin';
  const canSeeContent = isSuper || data.policy.data.leadsCanViewContent;
  const tz = data.policy.data.displayTimezone;
  const usesRange = dashboardUsage || ['/people', '/repositories', '/activity', '/git', '/models'].includes(section);
  const openFlags = an?.flags.filter((f) => !f.review).length ?? 0;
  const usageLoading = <Loading label="Loading usage…" error={analyticsError === analyticsScope ? 'Could not load usage.' : undefined} retry={load} />;

  const visibleNav = NAV.map((g) => ({
    ...g,
    items: g.items.filter((it) => (!it.superadminOnly || isSuper) && (!it.contentGate || canSeeContent)),
  })).filter((g) => g.items.length > 0);

  const inspectAlert = (al: AdminAlert) => {
    if (al.kind === 'account_detected' || al.kind === 'unaccounted_burn') go('/accounts');
    else if (al.kind === 'device_joined') go('/devices');
    else if (al.personId) go(`/people/${al.personId}`);
    else go('/devices');
  };

  const ackAlert = async (id: number) => {
    await call(`/api/dashboard/alerts/${id}/ack`, 'POST');
    await load();
  };

  const page = (() => {
    const personMatch = path.match(/^\/people\/(\d+)$/);
    if (personMatch) return an ? <PersonPage id={Number(personMatch[1])} data={data} a={an} range={range} go={go} reload={load} /> : usageLoading;
    const teamMatch = path.match(/^\/teams\/(\d+)$/);
    if (teamMatch && isSuper) return <TeamDetail id={Number(teamMatch[1])} data={data} go={go} reload={load} />;
    switch (section) {
      case '/people': return an ? <PeoplePage data={data} a={an} teamId={teamId} go={go} reload={load} /> : usageLoading;
      case '/devices': return <DevicesPage data={data} go={go} reload={load} />;
      case '/accounts': return <AccountsPage data={data} go={go} reload={load} />;
      case '/teams': return <TeamsPage data={data} go={go} onSelectTeam={setTeamId} reload={load} />;
      case '/repositories': return an ? <Repositories a={an} /> : usageLoading;
      case '/activity': return an ? <Activity a={an} teamId={teamId} people={data.people} go={go} /> : usageLoading;
      case '/git': return an ? (
        <div className="space-y-10">
          <Git a={an} team={data.people} isSuper={isSuper} go={go} onChange={load} />
          <RecentCommits tz={data.policy.data.displayTimezone} range={range} teamId={teamId} people={data.people} />
        </div>
      ) : usageLoading;
      case '/content': return canSeeContent
        ? <ContentPage data={data} teamId={teamId} initial={route.query} />
        : <Card title="Captured content"><p className="text-sm text-muted">Captured content is restricted to superadmins. A superadmin can enable team lead access on the Teams & Admins page.</p></Card>;
      case '/models': return an ? <ModelsPage a={an} /> : usageLoading;
      case '/reports': return <ReportsPage key={teamId} teamId={teamId} people={data.people} />;
      case '/alerts': return <AlertsPage teamId={teamId} openCount={alertCount ?? 0} onAck={ackAlert} onInspect={inspectAlert} />;
      case '/audit': return <AuditPage data={data} teamId={teamId} initial={route.query} />;
      case '/settings': return isSuper
        ? <SettingsPage data={data} onDone={load} />
        : <Card title="Settings"><p className="text-sm text-muted">Global settings are managed by superadmins.</p></Card>;
      default: return dashboardUsage ? (
        <div className="space-y-6">
          <a href="#/dashboard" onClick={() => window.scrollTo(0, 0)} className="inline-flex min-h-8 items-center text-sm underline underline-offset-4">Back to account allowance</a>
          <PageHead title="Usage details" sub="Sessions and API-price estimates cover your team selection. The Claude account selector sets the allowance window and chart." />
          {an ? <HomeUsage data={data} a={an} range={range} teamId={teamId} accountId={accountId} go={go} /> : usageLoading}
        </div>
      ) : (
        <Home
          data={data} a={an} teamId={teamId} accountId={accountId}
          alerts={alerts} alertCount={alertCount} alertError={alertsError === teamId}
          onInvite={() => { setQuickInvite(null); setQuickInviteOpen(true); }}
          go={go} reload={load} usageLoading={usageLoading}
        />
      );
    }
  })();

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[232px_1fr] lg:bg-[linear-gradient(to_right,var(--nav)_232px,var(--paper)_232px)]">
      <aside className={`${navOpen ? 'fixed inset-0 z-40 block' : 'hidden'} bg-[var(--nav)] text-[var(--nav-ink)] lg:sticky lg:top-0 lg:block lg:h-screen`}>
        <div className="flex h-full flex-col border-r border-white/5 px-3 py-5">
          <div className="flex items-center justify-between px-2">
            <a href="#/dashboard" onClick={() => setNavOpen(false)} className="flex items-center gap-2 font-semibold text-[var(--nav-ink)]">
              <span className="reading text-3xl text-[var(--nav-muted)]" aria-hidden>%</span>
              <span>Claude usage</span>
            </a>
            <button type="button" className="rounded p-1 lg:hidden" aria-label="Close menu" onClick={() => setNavOpen(false)}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
          </div>
          <nav aria-label="Main" className="mt-6 flex-1 space-y-5 overflow-y-auto">
            {visibleNav.map((g, i) => (
              <div key={i}>
                {g.section && <p className="px-2 pb-1 text-xs text-[var(--nav-muted)]">{g.section}</p>}
                <ul className="space-y-0.5">
                  {g.items.map((item) => {
                    const active = section === item.href || (item.href === '/dashboard' && section === '/');
                    return (
                      <li key={item.href}>
                        <a href={`#${item.href}`} onClick={() => setNavOpen(false)} aria-current={active ? 'page' : undefined}
                          className={`flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm ${active ? 'bg-[var(--nav-hover)] font-medium text-white shadow-[inset_2px_0_0_var(--nav-ink)]' : 'text-[var(--nav-ink)]/85 hover:bg-[var(--nav-hover)]'}`}>
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{item.icon}</svg>
                          <span className="flex-1">{item.label}</span>
                          {item.href === '/dashboard' && openFlags > 0 && (
                            <span className="rounded-full bg-ahead px-1.5 text-xs font-medium text-paper">{openFlags}</span>
                          )}
                          {item.href === '/alerts' && alertCount !== null && alertCount > 0 && (
                            <span className={`rounded-full px-1.5 text-xs font-medium text-paper ${alerts.some((x) => x.severity === 'critical') ? 'bg-limit' : 'bg-ahead'}`}>
                              {alertCount}
                            </span>
                          )}
                        </a>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </nav>
          <div className="mt-4 border-t border-white/10 px-2 pt-3 text-xs text-[var(--nav-muted)]">
            <p className="font-medium text-[var(--nav-ink)]">{viewer.name}</p>
            <p>{isSuper ? 'Superadmin' : 'Team lead'} · {tz.replace('_', ' ')}</p>
            <p className="mt-0.5">Updated {ago(new Date(at).toISOString())}</p>
            <button type="button" className="mt-1.5 hover:text-white" onClick={async () => { await call('/api/auth/logout', 'POST'); setTeamId(''); window.location.hash = '/dashboard'; clearSession(); }}>Sign out</button>
          </div>
        </div>
      </aside>

      <div className="min-w-0">
        <header className="sticky top-0 z-20 border-b border-rule bg-paper/95 backdrop-blur">
          <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center gap-3 px-4 py-3 sm:px-10">
            <button type="button" className="inline-flex items-center justify-center rounded-md border border-rule p-1.5 lg:hidden" aria-label="Open menu" onClick={() => setNavOpen(true)}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                <path d="M4 7h16M4 12h16M4 17h16" />
              </svg>
            </button>
            <GlobalSearch data={data} a={an} nav={visibleNav} go={go} />
            {data.teams.length > 0 && (isSuper || data.teams.length > 1) && (
              <select
                aria-label="Filter by team"
                value={teamId}
                onChange={(e) => setTeamId(e.target.value)}
                className="max-w-[48%] rounded-md border border-rule bg-card px-2.5 py-1.5 text-sm sm:max-w-64"
              >
                <option value="">{isSuper ? 'All teams' : 'All my teams'}</option>
                {data.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            )}
            {!dashboardHome && !isReportPage && data.accounts.length > 1 && (
              <select
                aria-label="Filter allowance by Claude account"
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="rounded-md border border-rule bg-card px-2.5 py-1.5 text-sm"
              >
                <option value="">All accounts</option>
                {data.accounts.map((c) => <option key={c.id ?? 'none'} value={c.id ?? 'none'}>{c.label}</option>)}
              </select>
            )}
            {usesRange && (
              <div role="radiogroup" aria-label="Date range" className="flex w-full overflow-x-auto rounded-md bg-band p-1 text-xs sm:ml-auto sm:w-auto sm:text-sm">
                {RANGES.map(([k, l]) => (
                  <button key={k} role="radio" aria-checked={range === k} onClick={() => setRange(k)}
                    className={`flex-1 whitespace-nowrap rounded px-2.5 py-1 sm:flex-none sm:px-3 ${range === k ? 'bg-card font-medium shadow-[0_0_0_1px_var(--rule)]' : 'text-ink/80 hover:text-ink'}`}>{l}</button>
                ))}
              </div>
            )}
          </div>
        </header>

        {!dashboardHome && <AlertBanner alerts={alerts} openCount={alertCount ?? 0} onAck={ackAlert} onInspect={inspectAlert} />}

        <PluginRepositoryContext.Provider value={data.pluginRepositoryUrl}>
          <main className="mx-auto w-full max-w-[1440px] px-4 py-8 sm:px-10">{page}</main>

          <InviteModal
            open={quickInviteOpen}
            invite={quickInvite}
            teams={data.teams}
            accounts={data.accounts}
            defaultTeamId={teamId ? Number(teamId) : (viewer.role === 'team_lead' ? viewer.teamIds[0] ?? null : null)}
            requireTeam={viewer.role === 'team_lead'}
            onClose={() => { setQuickInviteOpen(false); setQuickInvite(null); }}
            onCreated={(i) => { setQuickInvite(i); load(); }}
          />
        </PluginRepositoryContext.Provider>
      </div>
    </div>
  );
}

function GlobalSearch({ data, a, nav, go }: { data: Overview; a: AData | null; nav: NavGroup[]; go: (r: string) => void }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === '/' && !(e.target as HTMLElement).closest('input, textarea, select')) { e.preventDefault(); ref.current?.focus(); }
    };
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, []);
  const t = q.trim().toLowerCase();
  const results: { label: string; kind: string; route: string }[] = !t ? [] : [
    ...data.people.filter((p) => p.name.toLowerCase().includes(t) || p.gitEmails.some((e) => e.includes(t))).map((p) => ({ label: p.name, kind: 'Person', route: `/people/${p.id}` })),
    ...data.installations.filter((d) => d.name.toLowerCase().includes(t) || d.hostname?.toLowerCase().includes(t)).map((d) => ({ label: d.name, kind: 'Device', route: d.personId ? `/people/${d.personId}` : '/devices' })),
    ...(a?.repos ?? []).filter((r) => r.repo?.includes(t)).map((r) => ({ label: r.repo!, kind: 'Repository', route: '/repositories' })),
    ...nav.flatMap((g) => g.items).filter((it) => it.label.toLowerCase().includes(t)).map((it) => ({ label: it.label, kind: 'Page', route: it.href })),
  ].slice(0, 8);
  return (
    <div className="relative min-w-0 max-w-sm flex-1 sm:w-full sm:flex-none">
      <input ref={ref} type="search" value={q} placeholder="Search dashboard"
        aria-label="Search people, devices, repositories"
        onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => { if (e.key === 'Enter' && results[0]) { go(results[0].route); setQ(''); ref.current?.blur(); } }}
        className="w-full rounded-md border border-rule bg-card px-3 py-1.5 text-sm" />
      {open && results.length > 0 && (
        <ul className="absolute z-30 mt-1 w-full rounded-lg bg-card py-1 text-sm shadow-[var(--shadow-float)] ring-1 ring-rule">
          {results.map((r) => (
            <li key={r.kind + r.label + r.route}>
              <button className="flex w-full justify-between gap-3 px-3 py-1.5 text-left hover:bg-band" onMouseDown={() => { go(r.route); setQ(''); }}>
                <span>{r.label}</span><span className="text-xs text-muted">{r.kind}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function PersonPage({ id, data, a, range, go, reload }: { id: number; data: Overview; a: AData; range: string; go: (r: string) => void; reload: () => void }) {
  const p = data.people.find((x) => x.id === id);
  const [invite, setInvite] = useState<Invite | null>(null);
  if (!p) return <p className="text-muted">That person doesn’t exist. <a className="underline" href="#/people">Back to people</a></p>;
  const color = personColors(a.people.map((x) => x.pid));
  const devices = data.installations.filter((d) => d.personId === id);
  const status = personStatus(p, data.installations);
  const flags = a.flags.filter((f) => f.pid === id);
  const seen = lastSeen(devices.filter((d) => !d.revoked));
  const hasOutdated = devices.some((d) => !d.revoked && isOutdated(d.clientVersion, data.latestPluginVersion));
  const canSeeContent = data.viewer.role === 'superadmin' || data.policy.data.leadsCanViewContent;

  const newLink = async () => {
    const r = await call('/api/dashboard/invites', 'POST', { personId: id });
    if (r.status === 200) { setInvite({ ...r.data, name: p.name }); reload(); }
  };

  const reconnectDevice = async (deviceId: number, deviceName: string) => {
    const r = await call('/api/dashboard/invites', 'POST', { installationId: deviceId });
    if (r.status === 200) { setInvite({ ...r.data, name: p.name, deviceName }); reload(); }
  };

  const [teamMsg, setTeamMsg] = useState('');
  const changeTeam = async (nextTeamId: string) => {
    const r = await call(`/api/dashboard/people/${id}`, 'PATCH', { teamId: nextTeamId ? Number(nextTeamId) : null });
    const name = data.teams.find((t) => String(t.id) === nextTeamId)?.name;
    setTeamMsg(r.status === 200 ? (name ? `Moved to ${name}.` : 'Removed from the team.') : r.data?.error ?? 'Could not change the team.');
    reload();
  };

  return (
    <div className="space-y-8">
      <a href="#/people" className="text-sm text-muted hover:text-ink">← People</a>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <Avatar name={p.name} color={color(id)} />
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <PersonName p={p} onChange={reload} title />
              <Pill tone={status.tone}>{status.label}</Pill>
              {hasOutdated && <Pill tone="warn">Needs update</Pill>}
              {data.teams.length > 0 && (
                <select
                  aria-label="Assigned team"
                  value={p.teamId ? String(p.teamId) : ''}
                  onChange={(e) => changeTeam(e.target.value)}
                  className="rounded-md border border-rule bg-card px-2 py-0.5 text-xs"
                >
                  {data.viewer.role === 'superadmin' && <option value="">Unassigned team</option>}
                  {data.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              )}
              {teamMsg && <span role="status" className="text-xs text-muted">{teamMsg}</span>}
            </div>
            <p className="mt-1 text-sm text-muted">Added {ago(p.createdAt)}{seen ? ` · last active ${ago(seen)}` : ''}</p>
            <GitEmails p={p} onChange={reload} />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {canSeeContent && <a className="rounded-md border border-rule bg-card px-3 py-1.5 text-sm hover:bg-band" href={`#/content?personId=${id}`}>Captured content</a>}
          <a className="rounded-md border border-rule bg-card px-3 py-1.5 text-sm hover:bg-band" href={`#/audit?personId=${id}`}>Audit log</a>
          <button type="button" className="rounded-md bg-ink px-3 py-1.5 text-sm font-medium text-paper" onClick={newLink}>
            {devices.length ? 'New link for another device' : 'Send a new link'}
          </button>
        </div>
      </div>

      <InviteModal open={Boolean(invite)} invite={invite} onClose={() => setInvite(null)} onCreated={() => {}} />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2" title="Flags" sub="In the selected range. Mark one reviewed to hide it for a week; it returns if the pattern continues.">
          {flags.length ? <ul className="divide-y divide-rule">{flags.map((f) => <FlagItem key={f.key} f={f} go={go} reload={reload} onPersonPage />)}</ul>
            : <p className="text-sm text-muted">Nothing crosses your thresholds.</p>}
        </Card>
        <Card title="Devices" sub={p.openInvite ? `An unused link is open for ${p.openInvite.maxUses - p.openInvite.uses} more device${p.openInvite.maxUses - p.openInvite.uses === 1 ? '' : 's'}, expires in ${until(Date.parse(p.openInvite.expiresAt) / 1000)}.` : undefined}>
          {devices.length ? (
            <ul className="divide-y divide-rule text-sm">
              {devices.map((d) => (
                <li key={d.id} className="flex items-start justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <p className={`flex flex-wrap items-center gap-2 font-medium ${d.revoked ? 'text-muted line-through' : ''}`}>
                      <span>{d.name}</span>
                      {!d.revoked && isOutdated(d.clientVersion, data.latestPluginVersion) && <Pill tone="warn">Needs update</Pill>}
                    </p>
                    <p className="text-xs text-muted">{[d.accountLabel ?? 'account not reported yet', d.os, d.clientVersion ? d.clientVersion.replace(/^plugin-/, 'plugin ') : 'legacy / unknown plugin', d.lastSeenAt ? `last seen ${ago(d.lastSeenAt)}` : 'not seen yet'].filter(Boolean).join(', ')}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => reconnectDevice(d.id, d.name)}
                    className="shrink-0 text-xs font-medium text-muted hover:text-ink hover:underline"
                  >
                    Refresh token
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted">No device yet.</p>}
          <a href="#/devices" className="mt-3 inline-block text-sm text-muted hover:text-ink">Manage devices</a>
        </Card>
      </div>

      <Profile key={id} personId={id} range={range} hideHeader canDeleteSessions={data.canDeleteSessions} onSessionsDeleted={reload} />
    </div>
  );
}

function SettingsPage({ data, onDone }: { data: Overview; onDone: () => void }) {
  const repositoryUrl = useContext(PluginRepositoryContext);
  const meters = data.meters;
  return (
    <div className="space-y-10">
      <PageHead title="Settings" sub="On-device repository blocking, admin alert webhooks, flag thresholds, capture switches and allowance readings." />

      <div className="grid gap-8 xl:grid-cols-2">
        <Card title="Repository guard (on-device)" sub="Block or silently alert admins when a teammate runs Claude Code outside allowed work repositories. Settings changes and admin-only alerts never notify teammates; block mode stops prompts before tokens are spent (exit 2) and blocks cross-repo Edit/Write/Bash escapes.">
          <GuardSettings policy={data.policy.data} revision={data.policy.revision} onDone={onDone} />
        </Card>
        <Card title="Admin alerts & webhook" sub="Sends instant notifications to Slack, Discord, or any JSON webhook when critical alerts fire (60-minute cooldown per alert).">
          <WebhookSettings policy={data.policy.data} onDone={onDone} />
        </Card>
      </div>

      <div className="grid gap-8 xl:grid-cols-2">
        <Card title="Thresholds & retention" sub="Flags appear in Needs you and on each person’s profile. Changes apply immediately.">
          <Settings policy={data.policy.data} revision={data.policy.revision} onDone={onDone} />
        </Card>
        <Card title="Content capture" sub="Off by default. Each switch adds content to what devices send; the server drops anything switched off.">
          <CaptureSettings policy={data.policy.data} onDone={onDone} />
        </Card>
      </div>

      <Card title="Organization join link"
        sub="For a plugin your organization installs on every device through Claude Code managed settings. A device with this link joins without an invite, as a new person named after the computer, and moves to the right person on its own when its commit email matches a teammate’s.">
        <OrgJoinLink repositoryUrl={repositoryUrl} />
      </Card>

      <Card title="Allowance readings & plugin">
        {data.accounts.map((card) => {
          const mine = meters.filter((m) => m.accountId === card.id);
          return mine.length > 0 && (
            <div key={card.id ?? 'none'} className="mb-5">
              {data.accounts.length > 1 && <h3 className="mb-2 text-sm font-semibold">{card.label}</h3>}
              <div className="grid gap-5 sm:grid-cols-2">{mine.map((m) => <Meter key={m.meterKey} m={m} tz={data.policy.data.displayTimezone} />)}</div>
            </div>
          );
        })}
        {!meters.length && <NoReadings />}
        <ManualReading meters={meters} accounts={data.accounts} onDone={onDone} />
        <div className="mt-4 space-y-3 border-t border-rule pt-4 text-sm text-muted">
          <PluginAutoUpdate on={data.policy.data.pluginAutoUpdate} onDone={onDone} />
          <p>
            Latest plugin version: <strong className="text-ink">{data.latestPluginVersion ?? 'unknown'}</strong>. To update a device right away, or one that still shows Needs update, teammates run:
          </p>
          <Copy text={PLUGIN_UPDATE_CMD} label="Update plugin command" />
          <p className="text-xs">
            Teammates who installed from a previous marketplace repository can switch to the current URL, then restart Claude Code:
          </p>
          <Copy text={pluginMigrateCommand(repositoryUrl)} label="Switch marketplace to GitHub and update plugin" />
        </div>
      </Card>
    </div>
  );
}

function OrgJoinLink({ repositoryUrl }: { repositoryUrl: string }) {
  type Key = { createdAt: string; createdBy: string | null; uses: number; lastUsedAt: string | null };
  const [key, setKey] = useState<Key | null | undefined>(undefined);
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const r = await call<{ key: Key | null }>('/api/dashboard/org-join-key');
    if (r.status === 200) setKey(r.data.key); else setFailed(true);
  }, []);
  useEffect(() => { load(); }, [load]);
  const act = async (method: 'POST' | 'DELETE') => {
    setBusy(true);
    const r = await call<{ token?: string }>('/api/dashboard/org-join-key', method);
    setBusy(false); setFailed(r.status >= 400);
    setToken(method === 'POST' && r.status === 200 ? r.data.token ?? null : null);
    load();
  };
  // Claude Code expects the git marketplace type and URL to match the registered source on the device.
  const managed = token && JSON.stringify({
    extraKnownMarketplaces: { 'usage-monitor-tools': { source: { source: 'git', url: repositoryUrl }, autoUpdate: true } },
    enabledPlugins: { 'usage-monitor@usage-monitor-tools': true },
    env: { USAGE_MONITOR_JOIN_LINK: inviteLink(token) },
  }, null, 2);
  const btn = 'rounded-md border border-rule bg-card px-3 py-1.5 text-sm hover:bg-band disabled:opacity-50';
  return (
    <div className="space-y-3 text-sm">
      {key === undefined && !failed && <p role="status" className="text-muted">Loading…</p>}
      {key === null && <p className="text-muted">No link yet. Devices can join only with a personal invite.</p>}
      {key && (
        <p>
          <Pill tone="good">On</Pill>{' '}
          {`Created ${ago(key.createdAt)}${key.createdBy ? ` by ${key.createdBy}` : ''}; ${key.uses} device${key.uses === 1 ? '' : 's'} joined with it${key.lastUsedAt ? `, last ${ago(key.lastUsedAt)}` : ''}.`}
        </p>
      )}
      {managed && (
        <div>
          <p className="font-medium">Add this to your managed settings (claude.ai › Organization settings › Claude Code, or your MDM). It’s shown only once.</p>
          <Copy block text={managed} label="Managed settings with the organization join link" />
          <p className="mt-2 text-xs text-muted">
            Everyone in the organization can read managed settings, so anyone there can join a device with this link. Each one shows up
            here and under Alerts. Devices that already joined keep their own token if you replace or turn off the link.
          </p>
        </div>
      )}
      {failed && <p role="alert" className="text-xs text-limit">Couldn’t reach the server. Try again.</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} className={btn} onClick={() => act('POST')}>
          {key ? 'Replace link' : 'Create link'}
        </button>
        {key && <button type="button" disabled={busy} className={btn} onClick={() => act('DELETE')}>Turn off</button>}
      </div>
    </div>
  );
}

function PluginAutoUpdate({ on, onDone }: { on: boolean; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const toggle = async (next: boolean) => {
    setBusy(true);
    const r = await call('/api/dashboard/policy', 'PATCH', { pluginAutoUpdate: next });
    setBusy(false); setFailed(r.status >= 400);
    onDone();
  };
  return (
    <div className="flex flex-wrap items-start justify-between gap-4 rounded-lg border border-rule bg-card px-4 py-3.5">
      <div className="max-w-2xl">
        <p className="text-sm font-medium text-ink">Keep the plugin up to date on every device</p>
        <p className="text-xs">
          Turns on Claude Code’s own auto-update for this plugin at each teammate’s next session. Claude Code then installs new plugin
          versions in the background; teammates see one line, “Plugin updated, run /reload-plugins”, and the new version runs from
          their next launch. Devices with Claude Code’s updater switched off stay as they are.
        </p>
        {failed && <p role="alert" className="mt-1 text-xs text-limit">Couldn’t save. Try again.</p>}
      </div>
      <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-ink">
        <input type="checkbox" disabled={busy} checked={on} onChange={(e) => toggle(e.target.checked)} className="h-4 w-4 accent-[var(--fill)]" />
        {on ? 'On' : 'Off'}
      </label>
    </div>
  );
}

function GuardSettings({ policy, revision, onDone }: { policy: PolicyData; revision: number; onDone: () => void }) {
  const [work, setWork] = useState(policy.workNamespaces.join('\n'));
  const [outsideMode, setOutsideMode] = useState<GuardMode>(policy.outsideRepoMode);
  const [noRepoMode, setNoRepoMode] = useState<GuardMode>(policy.noRepoMode);
  const [msg, setMsg] = useState('');
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const workNamespaces = work.split('\n').map((l) => l.trim().toLowerCase().replace(/^https?:\/\//, '')).filter(Boolean);
    const r = await call('/api/dashboard/policy', 'PATCH', { workNamespaces, outsideRepoMode: outsideMode, noRepoMode });
    setMsg(r.status === 200 ? `Saved as policy revision ${r.data.revision}. Devices refresh guard rules within 60 seconds.` : 'Could not save guard settings.');
    if (r.status === 200) onDone();
  };
  const field = 'rounded-md border border-rule bg-paper px-3 py-2 text-sm';
  return (
    <form onSubmit={save} className="space-y-4">
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="font-medium">Allowed work namespaces (one per line)</span>
        <textarea className={`${field} h-24 font-mono text-xs`} placeholder={'github.com/tulip-tech/\ngitlab.com/your-company/'} value={work} onChange={(e) => setWork(e.target.value)} />
        <span className="text-xs text-muted">Merged with each teammate’s team-specific namespaces. Empty disables outside-repo blocking.</span>
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium">Outside-work repository</span>
          <select aria-label="Outside-work repository mode" className={field} value={outsideMode} onChange={(e) => setOutsideMode(e.target.value as GuardMode)}>
            <option value="off">Off (log only)</option>
            <option value="warn">Alert admin only (silent)</option>
            <option value="block">Block with exit 2 (0 tokens)</option>
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium">Directory with no git repo</span>
          <select aria-label="No-repository mode" className={field} value={noRepoMode} onChange={(e) => setNoRepoMode(e.target.value as GuardMode)}>
            <option value="off">Off (allow scratch folders)</option>
            <option value="warn">Alert admin only (silent)</option>
            <option value="block">Block with exit 2</option>
          </select>
        </label>
      </div>
      <div className="flex items-center gap-3">
        <button className="rounded-md bg-ink px-4 py-2 text-sm font-medium text-paper">Save guard rules</button>
      </div>
      <p className="text-xs text-muted">{msg || 'Devices refresh guard rules automatically on each session and every 60 seconds.'}</p>
    </form>
  );
}

const ALERT_EVENT_LABELS: [AlertKind, string][] = [
  ['plugin_disabled', 'Plugin hooks disabled (telemetry without SessionStart)'],
  ['outside_blocked', 'Outside-work session blocked (exit 2)'],
  ['outside_warned', 'Outside-work session warned'],
  ['unaccounted_burn', 'Unaccounted 5h quota jump (off-radar burn)'],
  ['inactive_device', 'Teammate silent past inactivity threshold'],
  ['account_detected', 'A device started using a Claude account nobody set up'],
  ['device_joined', 'A device joined with the organization link'],
];

function WebhookSettings({ policy, onDone }: { policy: PolicyData; onDone: () => void }) {
  const [url, setUrl] = useState(policy.webhookUrl);
  const [events, setEvents] = useState<AlertKind[]>(policy.webhookEvents);
  const [inactiveDays, setInactiveDays] = useState(String(policy.inactiveDaysAlert));
  const [jumpPct, setJumpPct] = useState(String(policy.unaccountedJumpPct));
  const [msg, setMsg] = useState('');
  const [testing, setTesting] = useState(false);

  const toggleEvent = (k: AlertKind) =>
    setEvents((cur) => (cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k]));

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const r = await call('/api/dashboard/policy', 'PATCH', {
      webhookUrl: url.trim(),
      webhookEvents: events,
      inactiveDaysAlert: Number(inactiveDays),
      unaccountedJumpPct: Number(jumpPct),
    });
    setMsg(r.status === 200 ? `Saved as policy revision ${r.data.revision}.` : r.data?.error ?? 'Check webhook URL (must start with https:// or http://) and numeric bounds.');
    if (r.status === 200) onDone();
  };

  const sendTest = async () => {
    setTesting(true);
    setMsg('');
    const r = await call('/api/dashboard/alerts/test-webhook', 'POST', url.trim() ? { url: url.trim() } : {});
    setTesting(false);
    setMsg(r.status === 200 ? `Test webhook delivered (HTTP ${r.data?.status ?? 200}).` : `Webhook failed: ${r.data?.error ?? 'check URL'}`);
  };

  const field = 'rounded-md border border-rule bg-paper px-3 py-2 text-sm';
  return (
    <form onSubmit={save} className="space-y-4">
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="font-medium">Webhook URL (Slack, Discord, or generic JSON)</span>
        <input type="url" className={field} placeholder="https://hooks.slack.com/services/..." value={url} onChange={(e) => setUrl(e.target.value)} />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">Inactive teammate alert (days)</span>
          <input type="number" min={0} max={90} className={field} value={inactiveDays} onChange={(e) => setInactiveDays(e.target.value)} />
          <span className="text-xs text-muted">0 disables silence alerts.</span>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">Unaccounted 5h jump (%)</span>
          <input type="number" min={0} max={100} className={field} value={jumpPct} onChange={(e) => setJumpPct(e.target.value)} />
          <span className="text-xs text-muted">Flags ghost usage when 5h quota spikes.</span>
        </label>
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Notify webhook on</legend>
        {ALERT_EVENT_LABELS.map(([k, label]) => (
          <label key={k} className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={events.includes(k)} onChange={() => toggleEvent(k)} className="size-4 accent-[var(--fill)]" />
            <span>{label}</span>
          </label>
        ))}
      </fieldset>
      <div className="flex flex-wrap items-center gap-2">
        <button className="rounded-md bg-ink px-4 py-2 text-sm font-medium text-paper">Save alert settings</button>
        <button type="button" disabled={testing || !url.trim()} onClick={sendTest}
          className="rounded-md border border-rule bg-card px-3.5 py-2 text-sm font-medium hover:bg-band disabled:opacity-50">
          {testing ? 'Sending…' : 'Send test webhook'}
        </button>
      </div>
      {msg && <p className="text-xs text-muted">{msg}</p>}
    </form>
  );
}

function NoReadings() {
  return (
    <div className="max-w-[60ch]">
      <h2 className="text-lg font-medium">No allowance reading yet</h2>
      <p className="mt-2 text-muted">
        Readings arrive when a teammate’s Claude Code finishes a response. Invite someone on the People page, or enter
        today’s numbers by hand from Settings › Usage on claude.ai.
      </p>
    </div>
  );
}

function ManualReading({ meters, accounts, onDone }: { meters: M[]; accounts: AccountCard[]; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const manualKeys = [...new Map(meters.filter((m) => m.source === 'manual').map((m) => [m.meterKey, m])).values()];
  const named = accounts.filter((c) => c.id !== null);
  const [f, setF] = useState({ meterKey: 'seven_day_fable', label: 'This week, Fable', pct: '', resets: '', accountId: String(named[0]?.id ?? '') });
  const [error, setError] = useState('');

  if (!open) {
    return (
      <p className="py-4 text-sm text-muted">
        Some meters, like the weekly Fable limit, aren’t reported by Claude Code.{' '}
        <button className="font-medium text-ink underline" onClick={() => setOpen(true)}>Enter a reading by hand</button>
      </p>
    );
  }
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const r = await call('/api/dashboard/quota-snapshots', 'POST', {
      meterKey: f.meterKey, label: f.label || null, usedPercentage: Number(f.pct),
      resetsAt: Math.round(Date.parse(f.resets) / 1000), accountId: f.accountId ? Number(f.accountId) : null,
    });
    if (r.status !== 200) return setError('Check the percentage (0 to 100) and the reset time.');
    setOpen(false); setError(''); onDone();
  };
  const field = 'rounded-md border border-rule bg-paper px-3 py-1.5';
  return (
    <form onSubmit={submit} className="my-4 rounded-lg border border-rule p-5">
      <h2 className="text-lg font-semibold">Enter a reading by hand</h2>
      <p className="mt-1 text-sm text-muted">Copy the numbers from Settings › Usage on claude.ai. Shown as entered by hand, never as live.</p>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        {named.length > 0 && (
          <label className="flex flex-col gap-1 text-sm">Account
            <select className={field} value={f.accountId} onChange={(e) => setF({ ...f, accountId: e.target.value })}>
              {named.map((c) => <option key={c.id} value={c.id!}>{c.label}</option>)}
              <option value="">Not linked to an account</option>
            </select>
          </label>
        )}
        <label className="flex flex-col gap-1 text-sm">Meter
          <input className={field} list="manual-meters" value={f.label}
            onChange={(e) => setF({ ...f, label: e.target.value, meterKey: keyFor(e.target.value, manualKeys) })} />
          <datalist id="manual-meters">{manualKeys.map((m) => <option key={m.meterKey} value={m.label ?? m.meterKey} />)}</datalist>
        </label>
        <label className="flex flex-col gap-1 text-sm">Used (%)
          <input className={`${field} w-24`} type="number" min={0} max={100} step="any" required value={f.pct} onChange={(e) => setF({ ...f, pct: e.target.value })} />
        </label>
        <label className="flex flex-col gap-1 text-sm">Resets at (your local time)
          <input className={field} type="datetime-local" required value={f.resets} onChange={(e) => setF({ ...f, resets: e.target.value })} />
        </label>
        <button className="rounded-md bg-ink px-4 py-2 text-sm font-medium text-paper">Save reading</button>
        <button type="button" className="px-2 py-2 text-sm text-muted" onClick={() => setOpen(false)}>Cancel</button>
      </div>
      {error && <p className="mt-3 text-sm text-limit">{error}</p>}
    </form>
  );
}

function keyFor(label: string, manual: M[]) {
  const hit = manual.find((m) => (m.label ?? m.meterKey) === label);
  if (hit) return hit.meterKey;
  const slug = label.toLowerCase().replace(/this week|weekly/g, 'seven_day').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  return (slug || 'manual').slice(0, 40);
}

function Settings({ policy, revision, onDone }: { policy: PolicyData; revision: number; onDone: () => void }) {
  const [staleMin, setStaleMin] = useState(String(Math.round(policy.freshnessThresholdSec / 60)));
  const [days, setDays] = useState(String(policy.retentionDays));
  const [tz, setTz] = useState(policy.displayTimezone);
  const [outsidePct, setOutsidePct] = useState(String(policy.flagOutsideWorkPct));
  const [nightPct, setNightPct] = useState(String(policy.flagNightPct));
  const [spike, setSpike] = useState(String(policy.flagSpikeMultiple));
  const [sdkPct, setSdkPct] = useState(String(policy.flagSdkPct));
  const [bypassPct, setBypassPct] = useState(String(policy.flagBypassPct));
  const [noRepoPct, setNoRepoPct] = useState(String(policy.flagNoRepoPct));
  const [msg, setMsg] = useState('');
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const r = await call('/api/dashboard/policy', 'PATCH', {
      freshnessThresholdSec: Number(staleMin) * 60, retentionDays: Number(days), displayTimezone: tz,
      flagOutsideWorkPct: Number(outsidePct), flagNightPct: Number(nightPct),
      flagSpikeMultiple: Number(spike), flagSdkPct: Number(sdkPct), flagBypassPct: Number(bypassPct), flagNoRepoPct: Number(noRepoPct),
    });
    setMsg(r.status === 200 ? `Saved as policy revision ${r.data.revision}. Devices pick up changes on their next session.` : 'Not saved: stale-after is 1 to 1440 minutes, history 1 to 365 days, thresholds 1 to 100%.');
    if (r.status === 200) onDone();
  };
  const field = 'rounded-md border border-rule bg-paper px-3 py-1.5';
  return (
    <form onSubmit={save} className="space-y-4">
      <div className="flex flex-wrap items-end gap-4">
        <label className="flex flex-col gap-1 text-sm">Mark readings stale after (minutes)
          <input className={`${field} w-28`} type="number" min={1} max={1440} value={staleMin} onChange={(e) => setStaleMin(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-sm">Keep request history (days)
          <input className={`${field} w-28`} type="number" min={1} max={365} value={days} onChange={(e) => setDays(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-sm">Show times in
          <input className={`${field} w-44`} value={tz} onChange={(e) => setTz(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-sm">Flag outside-work share at (%)
          <input className={`${field} w-28`} type="number" min={1} max={100} value={outsidePct} onChange={(e) => setOutsidePct(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-sm">Flag 00:00 to 06:00 share at (%)
          <input className={`${field} w-28`} type="number" min={1} max={100} value={nightPct} onChange={(e) => setNightPct(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-sm">Flag a day at (× their usual)
          <input className={`${field} w-28`} type="number" min={1.5} max={20} step={0.5} value={spike} onChange={(e) => setSpike(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-sm">Flag scripted share at (%)
          <input className={`${field} w-28`} type="number" min={1} max={100} value={sdkPct} onChange={(e) => setSdkPct(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-sm">Flag bypassed permissions at (%)
          <input className={`${field} w-28`} type="number" min={1} max={100} value={bypassPct} onChange={(e) => setBypassPct(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-sm">Flag no-repository share at (%)
          <input className={`${field} w-28`} type="number" min={1} max={100} value={noRepoPct} onChange={(e) => setNoRepoPct(e.target.value)} />
        </label>
      </div>
      <button className="rounded-md bg-ink px-4 py-2 text-sm font-medium text-paper">Save settings</button>
      <p className="text-xs text-muted">{msg || `Policy revision ${revision}. Devices pick up changes on their next session.`}</p>
    </form>
  );
}

function Login({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError('');
    const payload = email.trim() ? { email: email.trim(), password } : { password };
    const r = await call('/api/auth/login', 'POST', payload, AbortSignal.timeout(15_000)).catch(() => null);
    setSubmitting(false);
    if (r?.status === 200 && r.data?.ok) onDone();
    else if (r?.status === 401) setError(email.trim() ? 'Invalid email or password.' : 'That password is wrong. It is OWNER_PASSWORD in the server’s .env.');
    else setError('Could not sign in. Try again.');
  };
  return (
    <main className="grid min-h-screen place-items-center px-4">
      <form onSubmit={submit} className="w-full max-w-sm rounded-xl border border-rule bg-card p-6">
        <p className="reading text-[4.5rem] text-fill" aria-hidden>%</p>
        <h1 className="mt-3 text-2xl font-semibold">Claude usage</h1>
        <p className="mt-1 text-sm text-muted">Sign in to inspect your team’s Claude Code allowance, sessions and guardrails.</p>
        <div className="mt-5">
          <label className="flex flex-col gap-1 text-sm">Email
            <input type="email" autoComplete="username" value={email} placeholder="lead@company.com (optional for superadmin)"
              onChange={(e) => setEmail(e.target.value)} className="rounded-md border border-rule bg-paper px-3 py-2 text-sm" />
          </label>
          <p className="mt-1 text-xs text-muted">Leave blank to sign in with the primary superadmin secret.</p>
        </div>
        <label className="mt-4 flex flex-col gap-1 text-sm">Owner password
          <input type="password" autoFocus autoComplete="current-password" value={password}
            onChange={(e) => setPassword(e.target.value)} className="rounded-md border border-rule bg-paper px-3 py-2 text-base" />
        </label>
        {error && <p role="alert" className="mt-2 text-sm text-limit">{error}</p>}
        <button disabled={submitting} className="mt-5 w-full rounded-md bg-ink py-2.5 font-medium text-paper disabled:opacity-60">{submitting ? 'Signing in…' : 'Sign in'}</button>
      </form>
    </main>
  );
}
