import type { DeveloperReport, DeveloperReportDetail, ReportUsage } from '@usage-monitor/contracts';
import { z } from 'zod';
import type { Sql } from './app.ts';
import { resolveRange } from './analytics.ts';
import { encodeCsv } from './csv.ts';
import { classifyRepo } from './profile.ts';

const DAY = 86_400_000;
const MAX_ROWS = 5_000;
const id = z.string().regex(/^[1-9]\d*$/).refine((value) => Number.isSafeInteger(Number(value)));
const date = z.iso.date().refine((value) => !value.startsWith('0000-'));
export const reportFilters = z.strictObject({
  teamId: id.optional(), personId: id.optional(), repo: z.string().trim().max(200).optional(),
  from: date.optional(), to: date.optional(),
  view: z.enum(['developers', 'repositories']).optional(),
});

function lastCompletedWeek(timezone: string) {
  const localDate = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const today = new Date(`${localDate}T00:00:00Z`);
  const monday = today.getTime() - ((today.getUTCDay() + 6) % 7) * DAY;
  return { from: new Date(monday - 7 * DAY).toISOString().slice(0, 10), to: new Date(monday - DAY).toISOString().slice(0, 10) };
}

export async function developerReport(sql: Sql, filters: z.infer<typeof reportFilters>, opts: {
  teamIds: number[] | null; timezone: string; workNamespaces: string[]; gitSyncConfigured: boolean;
}): Promise<{ report: DeveloperReport } | { error: string }> {
  const { teamIds, timezone, workNamespaces, gitSyncConfigured } = opts;
  if (Boolean(filters.from) !== Boolean(filters.to)) return { error: 'Select both a start and an end date.' };
  const { from, to } = filters.from && filters.to ? { from: filters.from, to: filters.to } : lastCompletedWeek(timezone);
  const days = (Date.parse(to) - Date.parse(from)) / DAY + 1;
  if (!(days >= 1 && days <= 31)) return { error: 'Choose an ordered date range of at most 31 days.' };

  const report: DeveloperReport = { from, to, timezone, gitSyncConfigured, people: [], detail: [] };
  const personId = filters.personId ? Number(filters.personId) : null;
  const roster = await sql`
    select p.id, p.name, t.name as team, t.work_namespaces as team_namespaces,
      exists (
        select 1 from unnest(p.git_emails) as mapped(email)
        where not exists (select 1 from people other where other.id <> p.id and mapped.email = any(other.git_emails))
      ) as git_mapped
    from people p left join teams t on t.id = p.team_id
    where (${teamIds === null} or p.team_id = any(${teamIds ?? []}::bigint[]))
      and (${personId}::bigint is null or p.id = ${personId})
    order by p.name, p.id`;
  if (!roster.length) return { report };

  const ids = roster.map((p) => Number(p.id));
  const repo = filters.repo?.toLowerCase() || null;
  const range = await resolveRange(sql, `range:${from}..${to}`, timezone);
  const [usage, commits] = await Promise.all([
    sql`
      select i.person_id, e.repo, e.model, nullif(nullif(e.effort, ''), 'unspecified') as effort, grouping(e.model) = 1 as total,
        count(*)::int as requests,
        count(distinct (e.installation_id, e.session_id)) filter (where e.session_id is not null)::int as sessions,
        count(distinct e.repo)::int as repositories,
        coalesce(sum(e.input_tokens), 0)::float8 as input_tokens,
        coalesce(sum(e.output_tokens), 0)::float8 as output_tokens,
        coalesce(sum(e.cost_usd), 0)::float8 as cost
      from dashboard_usage_events e join installations i on i.id = e.installation_id
      where e.event_time >= ${range.start} and e.event_time < ${range.end}
        and i.person_id = any(${ids}::bigint[])
        and (${repo}::text is null or strpos(lower(e.repo), ${repo}) > 0)
      group by grouping sets ((i.person_id), (i.person_id, e.repo, e.model, nullif(nullif(e.effort, ''), 'unspecified')))
      limit ${MAX_ROWS + ids.length + 1}`,
    sql`
      select p.id as person_id, g.repo, count(*)::int as commits
      from dashboard_git_commits g join people p on g.author_email = any(p.git_emails)
      where g.committed_at >= ${range.start} and g.committed_at < ${range.end}
        and p.id = any(${ids}::bigint[])
        and (${repo}::text is null or strpos(lower(g.repo), ${repo}) > 0)
        and not exists (select 1 from people other where other.id <> p.id and g.author_email = any(other.git_emails))
      group by p.id, g.repo limit ${MAX_ROWS + 1}`,
  ]);
  if (usage.length === MAX_ROWS + ids.length + 1 || usage.filter((row) => !row.total).length + commits.length > MAX_ROWS) {
    return { error: 'This report has too many rows. Narrow the date range, team, developer, or repository.' };
  }

  const byPerson = new Map(roster.map((p) => [Number(p.id), p]));
  const totals = new Map(usage.filter((u) => u.total).map((u) => [Number(u.person_id), u]));
  const gitTotals = new Map<number, number>();
  for (const commit of commits) {
    const personId = Number(commit.person_id);
    gitTotals.set(personId, (gitTotals.get(personId) ?? 0) + Number(commit.commits));
  }
  const identity = (personId: number) => {
    const p = byPerson.get(personId)!;
    return { personId, developer: String(p.name), team: p.team as string | null };
  };
  const detailIdentity = (personId: number, repository: string | null) => {
    const namespaces = [...workNamespaces, ...(byPerson.get(personId)!.team_namespaces ?? []) as string[]];
    const cls = classifyRepo(repository, namespaces);
    const repositoryType = cls === 'none' ? 'No repository reported' : !namespaces.length ? 'Work namespaces unavailable'
      : cls === 'work' ? 'Work' : 'Outside configured work';
    return { ...identity(personId), repository, repositoryType } as const;
  };
  const measures = (row?: Record<string, unknown>): ReportUsage => ({
    sessions: Number(row?.sessions ?? 0), requests: Number(row?.requests ?? 0),
    inputTokens: Number(row?.input_tokens ?? 0), outputTokens: Number(row?.output_tokens ?? 0), estimatedApiCostUsd: Number(row?.cost ?? 0),
  });

  for (const id of ids) {
    const total = totals.get(id);
    if (!total && !gitTotals.has(id)) continue;
    report.people.push({ ...identity(id), ...measures(total), usageRepositories: Number(total?.repositories ?? 0),
      syncedCommits: gitTotals.get(id) ?? (gitSyncConfigured && byPerson.get(id)!.git_mapped ? 0 : null) });
  }
  report.detail = [
    ...usage.filter((u) => !u.total).map((u): DeveloperReportDetail => ({
      ...detailIdentity(Number(u.person_id), u.repo as string | null), source: 'Claude Code', model: String(u.model),
      effort: u.effort as string | null, usage: measures(u),
    })),
    ...commits.map((g): DeveloperReportDetail => ({
      ...detailIdentity(Number(g.person_id), g.repo as string), source: 'Git sync', commits: Number(g.commits),
    })),
  ].sort((a, b) => a.developer.localeCompare(b.developer) || a.personId - b.personId || (a.repository ?? '').localeCompare(b.repository ?? '')
    || a.source.localeCompare(b.source) || (a.source === 'Claude Code' && b.source === 'Claude Code'
      ? a.model.localeCompare(b.model) || (a.effort ?? '').localeCompare(b.effort ?? '') : 0));
  return { report };
}

export function developerReportCsv(report: DeveloperReport, view: 'developers' | 'repositories') {
  const header = ['From', 'Through', 'Timezone', 'Developer', 'Team'];
  const counts = ['Sessions', 'Requests', 'Input tokens', 'Output tokens', 'Estimated API cost (USD)'];
  const period = [report.from, report.to, report.timezone];
  const values = (m: ReportUsage) => [m.sessions, m.requests, m.inputTokens, m.outputTokens, m.estimatedApiCostUsd];
  if (view === 'developers') return encodeCsv([
    [...header, ...counts, 'Repositories with Claude Code usage', 'Synced Git commits'],
    ...report.people.map((p) => [...period, p.developer, p.team, ...values(p), p.usageRepositories, p.syncedCommits]),
  ]);
  return encodeCsv([
    [...header, 'Repository', 'Repository type', 'Source', 'Model', 'Effort', ...counts, 'Synced Git commits'],
    ...report.detail.map((r) => [...period, r.developer, r.team, r.repository, r.repositoryType, r.source,
      ...(r.source === 'Claude Code' ? [r.model, r.effort ?? 'Unreported', ...values(r.usage), null] : [null, null, null, null, null, null, null, r.commits])]),
  ]);
}
