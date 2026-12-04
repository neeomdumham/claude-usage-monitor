import { useEffect, useState, type FormEvent } from 'react';
import type { DeveloperReport } from '../../../packages/contracts/src/report.ts';
import { call, usd, type Person } from './lib.ts';
import { Chips, EffortBadge, Loading, PageHead, Th } from './ui.tsx';

type View = 'repositories' | 'developers';
const endpoint = '/api/dashboard/reports/developers';
const field = 'min-h-9 min-w-0 w-full rounded-md border border-rule bg-card px-2.5 py-1.5 text-sm';

export function ReportsPage({ teamId, people }: { teamId: string; people: Person[] }) {
  const [view, setView] = useState<View>('repositories');
  const [filters, setFilters] = useState('');
  const [run, setRun] = useState(0);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [report, setReport] = useState<DeveloperReport | null>(null);
  const [error, setError] = useState<string>();
  const query = new URLSearchParams(filters);
  if (teamId) query.set('teamId', teamId);
  const request = query.toString();

  useEffect(() => {
    const abort = new AbortController();
    const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(25_000)]);
    setReport(null);
    setError(undefined);
    call<DeveloperReport | { error: string }>(`${endpoint}?${request}`, 'GET', undefined, signal).then((r) => {
      if (abort.signal.aborted) return;
      if (r.status === 200 && r.data && 'people' in r.data) {
        const data = r.data;
        setReport(data);
        setFrom((date) => date || data.from);
        setTo((date) => date || data.to);
      } else {
        setError(r.data && 'error' in r.data ? r.data.error : 'Could not generate the report.');
      }
    }).catch(() => { if (!abort.signal.aborted) setError('Could not generate the report.'); });
    return () => abort.abort();
  }, [request, run]);

  function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const next = new URLSearchParams();
    for (const key of ['from', 'to', 'personId', 'repo']) {
      const value = String(form.get(key) ?? '').trim();
      if (value) next.set(key, value);
    }
    setReport(null);
    setError(undefined);
    setFilters(next.toString());
    setRun((n) => n + 1);
  }

  const exportQuery = new URLSearchParams(request);
  if (report) {
    exportQuery.set('from', report.from);
    exportQuery.set('to', report.to);
  }
  exportQuery.set('view', view);

  return (
    <div className="space-y-6">
      <PageHead title="Developer activity report" sub="Review Claude Code usage by repository, model and effort, alongside synced Git commits." />
      <form onSubmit={generate} className="grid gap-3 border-y border-rule py-4 sm:grid-cols-2 xl:grid-cols-[minmax(9rem,0.8fr)_minmax(9rem,0.8fr)_minmax(0,1fr)_minmax(0,1.2fr)_auto] xl:items-end">
        <label className="flex min-w-0 flex-col gap-1 text-sm font-medium">From
          <input name="from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={field} required />
        </label>
        <label className="flex min-w-0 flex-col gap-1 text-sm font-medium">Through
          <input name="to" type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className={field} required />
        </label>
        <label className="flex min-w-0 flex-col gap-1 text-sm font-medium">Developer
          <select name="personId" className={field}>
            <option value="">All developers</option>
            {people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
          </select>
        </label>
        <label className="flex min-w-0 flex-col gap-1 text-sm font-medium">Repository contains
          <input name="repo" type="search" maxLength={200} placeholder="Search by repository name" className={field} />
        </label>
        <button type="submit" className="min-h-9 justify-self-start rounded-md bg-ink px-4 py-2 text-sm font-medium text-paper">Generate report</button>
      </form>

      {report ? (
        <section aria-label="Report preview" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">Report preview</h2>
              <p className="text-sm text-muted">{periodLabel(report)}</p>
            </div>
            <a href={`${endpoint}.csv?${exportQuery}`} className="inline-flex min-h-9 items-center rounded-md border border-rule bg-card px-3 text-sm font-medium hover:bg-band">Download CSV</a>
          </div>
          <Chips value={view} onChange={setView} label="Report breakdown" options={[
            ['repositories', 'By repository', report.detail.length], ['developers', 'By developer', report.people.length],
          ]} />
          {view === 'repositories' ? <RepositoryDetails rows={report.detail} /> : <DeveloperTotals rows={report.people} />}
          <p className="max-w-[75ch] text-xs leading-relaxed text-muted">
            Sessions count reported session IDs. A session can appear in several repository, model or effort rows. API cost is an estimate.
            {' '}Git counts include commits with a unique mapped author email.{!report.gitSyncConfigured && ' Git sync is off. Any shown commits are from previously synced data.'}
          </p>
        </section>
      ) : <Loading label="Generating developer activity report…" error={error} retry={() => setRun((n) => n + 1)} />}
    </div>
  );
}

function periodLabel(report: DeveloperReport) {
  const fmt = new Intl.DateTimeFormat('en', { timeZone: 'UTC', dateStyle: 'medium' });
  const label = fmt.formatRange(new Date(report.from), new Date(report.to));
  return `${label} (${report.timezone.replaceAll('_', ' ')})`;
}

const number = (value: number) => value.toLocaleString();

function RepositoryDetails({ rows }: { rows: DeveloperReport['detail'] }) {
  if (!rows.length) return <p className="border-y border-rule py-4 text-sm text-muted">No Claude Code usage or mapped Git commits for these filters.</p>;
  return (
    <>
      <div className="overflow-x-auto rounded-md border border-rule" role="region" aria-label="Repository breakdown table" tabIndex={0}>
        <table className="w-full text-sm tabular-nums">
          <caption className="sr-only">Activity by developer, repository, model and effort</caption>
          <thead className="border-b border-rule bg-band"><tr>
            <Th>Developer</Th><Th>Repository</Th><Th>Model</Th><Th>Effort</Th><Th right>Sessions</Th><Th right>Requests</Th><Th right>Est. API cost</Th><Th right>Git commits</Th>
          </tr></thead>
          <tbody className="divide-y divide-rule">
            {rows.slice(0, 100).map((r) => {
              const claude = r.source === 'Claude Code';
              return (
                <tr key={JSON.stringify([r.personId, r.repository, r.source, claude ? r.model : null, claude ? r.effort : null])}>
                  <td className="px-3 py-3"><a className="font-medium hover:underline" href={`#/people/${r.personId}`}>{r.developer}</a>{r.team && <p className="text-xs text-muted">{r.team}</p>}</td>
                  <td className="max-w-64 px-3 py-3"><span className="wrap-break-word">{r.repository ?? 'No repository reported'}</span>{r.repository && <p className="text-xs text-muted">{r.repositoryType}</p>}</td>
                  <td className="px-3 py-3">{claude ? r.model : <span className="text-xs text-muted">Git sync</span>}</td>
                  <td className="px-3 py-3">{claude && r.effort && r.effort !== 'unspecified' ? <EffortBadge effort={r.effort} /> : <span className="text-xs text-muted">{claude ? 'Unreported' : '—'}</span>}</td>
                  <td className="px-3 text-right">{claude ? number(r.usage.sessions) : '—'}</td>
                  <td className="px-3 text-right">{claude ? number(r.usage.requests) : '—'}</td>
                  <td className="whitespace-nowrap px-3 text-right">{claude ? usd(r.usage.estimatedApiCostUsd) : '—'}</td>
                  <td className="px-3 text-right">{claude ? '—' : number(r.commits)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {rows.length > 100 && <p className="text-sm text-muted">Showing the first 100 of {number(rows.length)} rows. Download the CSV for all rows.</p>}
    </>
  );
}

function DeveloperTotals({ rows }: { rows: DeveloperReport['people'] }) {
  if (!rows.length) return <p className="border-y border-rule py-4 text-sm text-muted">No developer activity for these filters.</p>;
  return (
    <>
      <div className="overflow-x-auto rounded-md border border-rule" role="region" aria-label="Developer totals table" tabIndex={0}>
        <table className="w-full text-sm tabular-nums">
          <caption className="sr-only">Claude Code usage and Git commits by developer</caption>
          <thead className="border-b border-rule bg-band"><tr>
            <Th>Developer</Th><Th>Team</Th><Th right>Sessions</Th><Th right>Requests</Th><Th right>Usage repos</Th><Th right>Est. API cost</Th><Th right>Git commits</Th>
          </tr></thead>
          <tbody className="divide-y divide-rule">
            {rows.slice(0, 100).map((p) => (
              <tr key={p.personId}>
                <td className="px-3 py-3"><a className="font-medium hover:underline" href={`#/people/${p.personId}`}>{p.developer}</a></td>
                <td className="px-3 text-muted">{p.team ?? 'Unassigned'}</td>
                <td className="px-3 text-right">{number(p.sessions)}</td><td className="px-3 text-right">{number(p.requests)}</td>
                <td className="px-3 text-right">{number(p.usageRepositories)}</td><td className="whitespace-nowrap px-3 text-right">{usd(p.estimatedApiCostUsd)}</td>
                <td className="px-3 text-right">{p.syncedCommits === null ? '—' : number(p.syncedCommits)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > 100 && <p className="text-sm text-muted">Showing the first 100 of {number(rows.length)} developers. Download the CSV for all rows.</p>}
    </>
  );
}
