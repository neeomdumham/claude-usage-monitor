// Synthetic team for designing and testing the dashboard. Writes ONLY to the database in DATABASE_URL and refuses
// to touch one that already has people in it, so it can't pollute a real monitor.
//   docker compose --profile demo up --build demo   -> http://localhost:5174 (password: demo)
import { createHash } from 'node:crypto';
import postgres from 'postgres';
import { DEFAULT_POLICY } from '@usage-monitor/contracts';
import { migrate, PLUGIN_VERSION } from './app.ts';
import { hashPassword } from './auth.ts';
const CURRENT = `plugin-${PLUGIN_VERSION}`;

const sql = postgres(process.env.DATABASE_URL!, { onnotice: () => {} });
await migrate(sql);
if ((await sql`select count(*)::int as n from people`)[0].n > 0) {
  console.log('seed-demo: database already has people, leaving it alone');
  process.exit(0);
}

// Deterministic randomness: the same demo every time, so screenshots are comparable.
let seed = 42;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const pick = <T>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const DAY = 86400_000;
const now = Date.now();

await sql`insert into policies (data) values (${sql.json({
  ...DEFAULT_POLICY, workNamespaces: ['gitlab.com/northwind'],
  outsideRepoMode: 'warn', noRepoMode: 'off',
  capturePrompts: true, captureToolDetails: true, captureFileContent: true, captureErrors: true, captureGitDetails: true,
})})`;

// Two teams + one Team Lead (shamim@northwind.dev / demo-lead) for RBAC testing alongside the default superadmin.
const [backendTeam] = await sql`insert into teams (name, slug, work_namespaces) values ('Backend', 'backend', ${['gitlab.com/northwind/api', 'gitlab.com/northwind/infra']}) returning id`;
const [frontendTeam] = await sql`insert into teams (name, slug, work_namespaces) values ('Frontend', 'frontend', ${['gitlab.com/northwind/web', 'gitlab.com/northwind/mobile']}) returning id`;
const [leadUser] = await sql`insert into users (email, name, password_hash, role) values ('shamim@northwind.dev', 'Shamim Hasan', ${hashPassword('demo-lead')}, 'team_lead') returning id`;
await sql`insert into user_teams (user_id, team_id) values (${leadUser.id}, ${backendTeam.id})`;

// Three Claude accounts, each with its own allowance: one per team plus a shared one both teams draw on.
// Frontend's was never set up by an admin, so it shows as detected-but-unnamed.
const acct = async (label: string, teamId: unknown, key: string) =>
  Number((await sql`insert into accounts (label, team_id, account_key) values (${label}, ${teamId as number | null}, ${sha(`acct:${key}`)}) returning id`)[0].id);
const ACCOUNTS = {
  backend: await acct('Backend seat', backendTeam.id, 'backend'),
  frontend: await acct('Unlabeled account 2', frontendTeam.id, 'frontend'),
  shared: await acct('Shared research seat', null, 'shared'),
};
const DEVICE_ACCOUNT: Record<string, number> = {
  'rafi-mbp': ACCOUNTS.backend, 'rafi-desktop': ACCOUNTS.shared, 'tanvir-mbp': ACCOUNTS.backend,
  'sadia-air': ACCOUNTS.backend, 'sadia-ci-box': ACCOUNTS.shared, 'nila-thinkpad': ACCOUNTS.frontend, 'imran-mbp': ACCOUNTS.shared,
};

type P = { name: string; teamId: number; devices: string[]; email: string; perDay: number; night: number; outside: number; none: number; sdk: number; models: string[]; labels?: string[] };
const TEAM: P[] = [
  { name: 'Rafi Ahmed', teamId: Number(backendTeam.id), devices: ['rafi-mbp', 'rafi-desktop'], email: 'rafi@northwind.dev', perDay: 34, night: 0.03, outside: 0.05, none: 0.1, sdk: 0.05, models: ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-sonnet-5-5'] },
  { name: 'Nila Chowdhury', teamId: Number(frontendTeam.id), devices: ['nila-thinkpad'], email: 'nila@northwind.dev', perDay: 26, night: 0.02, outside: 0.04, none: 0.15, sdk: 0.02, models: ['claude-sonnet-5-5', 'claude-haiku-5-5'] },
  { name: 'Tanvir Hossain', teamId: Number(backendTeam.id), devices: ['tanvir-mbp'], email: 'tanvir@northwind.dev', perDay: 41, night: 0.34, outside: 0.48, none: 0.2, sdk: 0.1, models: ['claude-opus-5-5', 'claude-opus-5-5', 'claude-sonnet-5-5'], labels: ['non-work', 'non-work', 'non-work', 'credential-pasted'] },
  { name: 'Sadia Karim', teamId: Number(backendTeam.id), devices: ['sadia-air', 'sadia-ci-box'], email: 'sadia@northwind.dev', perDay: 22, night: 0.08, outside: 0.02, none: 0.05, sdk: 0.62, models: ['claude-sonnet-5-5', 'claude-haiku-5-5'] },
  { name: 'Imran Malik', teamId: Number(frontendTeam.id), devices: ['imran-mbp'], email: 'imran@northwind.dev', perDay: 6, night: 0, outside: 0, none: 0.3, sdk: 0, models: ['claude-sonnet-5-5'] },
];
const WORK = ['gitlab.com/northwind/api', 'gitlab.com/northwind/web', 'gitlab.com/northwind/mobile', 'gitlab.com/northwind/infra'];
const OUTSIDE = ['github.com/tanvir-h/side-project', 'github.com/someone/fork-of-ui'];
const PRICE: Record<string, number> = { 'claude-opus-5-5': 0.09, 'claude-sonnet-5-5': 0.03, 'claude-haiku-5-5': 0.006 };
const TOOLS = ['Read', 'Edit', 'Bash', 'Grep', 'Write', 'Glob', 'WebFetch', 'Agent'];

// One setup token per person; Sadia's CI box runs on Rafi's token, which the dashboard should flag.
const creds: number[] = [];
for (const p of TEAM) creds.push((await sql`insert into credentials (fingerprint) values (${sha(`token:${p.name}`)}) returning id`)[0].id);

let n = 0;
for (const [pi, p] of TEAM.entries()) {
  const joined = new Date(now - (29 - pi) * DAY);
  const [person] = await sql`insert into people (name, team_id, created_at, git_emails) values (${p.name}, ${p.teamId}, ${joined}, ${[p.email]}) returning id`;
  await sql`insert into audit_log (at, actor, action, person_id, details) values (${joined}, 'owner', 'person.added', ${person.id}, ${sql.json({ name: p.name })})`;
  for (const [di, host] of p.devices.entries()) {
    const [inst] = await sql`insert into installations (name, token_hash, person_id, hostname, os, created_at, last_heartbeat_at, client_version, capabilities, account_id)
      values (${host}, ${sha(host)}, ${person.id}, ${host}, ${pick(['Darwin', 'Linux'])}, ${joined},
        ${new Date(now - (di ? 3 * DAY : rnd() * 3600_000))}, ${pi === 4 ? 'plugin-0.2.0' : CURRENT}, ${sql.json({ otlpDirect: true, statuslineBridge: true, tokenFingerprint: true })},
        ${DEVICE_ACCOUNT[host]})
      returning id`;
    await sql`insert into audit_log (at, actor, action, person_id, installation_id, details) values (${joined}, 'device', 'device.joined', ${person.id}, ${inst.id}, ${sql.json({ hostname: host, os: 'Darwin', pluginVersion: CURRENT })})`;
    const credId = host === 'sadia-ci-box' ? creds[0] : creds[pi];
    await sql`insert into credential_bindings (installation_id, credential_id) values (${inst.id}, ${credId}) on conflict do nothing`;

    const usage: any[] = [], activity: any[] = [], metrics: any[] = [];
    for (let d = 29 - pi; d >= 0; d--) {
      const weekend = new Date(now - d * DAY).getUTCDay() % 6 === 0;
      const count = Math.round((p.perDay / p.devices.length) * (weekend ? 0.2 : 1) * (0.6 + rnd() * 0.8) * (d === 0 && pi === 0 ? 3.5 : 1));
      for (let s = 0; s < Math.max(1, Math.round(count / 12)); s++) {
        const session = `demo-${host}-${d}-${s}`;
        const night = rnd() < p.night;
        // Dhaka is UTC+6: 03:00-09:00 UTC is office hours there, 18:00-24:00 UTC is midnight to 06:00.
        const startH = night ? 18 + rnd() * 5 : 3 + rnd() * 8;
        const start = now - d * DAY - (now % DAY) + startH * 3600_000;
        const r = rnd();
        const repo = r < p.none ? null : r < p.none + p.outside ? pick(OUTSIDE) : pick(WORK);
        const sdk = rnd() < p.sdk;
        if (start > now) continue;
        await sql`insert into session_bindings (session_id, installation_id, credential_id) values (${session}, ${inst.id}, ${credId}) on conflict do nothing`;
        for (let k = 0; k < 12; k++) {
          const t = new Date(start + k * (60 + rnd() * 240) * 1000);
          if (t.getTime() > now) break;
          const model = pick(p.models);
          const effort = model === 'claude-opus-5-5'
            ? (rnd() < 0.28 ? 'xhigh' : rnd() < 0.8 ? 'high' : 'medium')
            : model === 'claude-sonnet-5-5'
              ? (rnd() < 0.45 ? 'high' : 'medium')
              : 'medium';
          const out = Math.round(300 + rnd() * 2500), inp = Math.round(2000 + rnd() * 9000);
          const cacheRead = Math.round(inp * (2 + rnd() * 8));
          usage.push({ source_event_id: `u${++n}`, installation_id: inst.id, credential_id: null, session_id: session, model, event_time: t,
            input_tokens: inp, output_tokens: out, cache_read_tokens: cacheRead, cache_creation_tokens: Math.round(inp * 0.3),
            cost_usd: +(PRICE[model] * (out / 1000) * 4 + PRICE[model] * (inp / 1000) * 0.2 + PRICE[model] * (cacheRead / 1000) * 0.02).toFixed(4),
            duration_ms: Math.round(2000 + rnd() * 20000), query_source: rnd() < 0.2 ? 'subagent' : 'repl_main_thread',
            effort, speed: null, repo, entrypoint: sdk ? 'sdk-cli' : 'cli', prompt_id: null, request_id: `req${n}`, agent_id: null, parent_agent_id: null,
            account_id: DEVICE_ACCOUNT[host] });
          const tool = pick(TOOLS);
          activity.push({ source_event_id: `a${++n}`, installation_id: inst.id, session_id: session, event_name: 'tool_result', event_time: t, repo,
            attrs: sql.json({ tool_name: tool, success: rnd() < 0.93 ? 'true' : 'false', duration_ms: String(Math.round(50 + rnd() * 4000)) }) });
          activity.push({ source_event_id: `a${++n}`, installation_id: inst.id, session_id: session, event_name: 'tool_decision', event_time: t, repo,
            attrs: sql.json({ tool_name: tool, decision: 'accept', source: 'config', permission_mode: pi === 3 && rnd() < 0.4 ? 'bypassPermissions' : pick(['default', 'acceptEdits', 'auto']) }) });
          if (k % 3 === 0) activity.push({ source_event_id: `a${++n}`, installation_id: inst.id, session_id: session, event_name: 'user_prompt', event_time: t, repo,
            attrs: sql.json({ prompt_length: String(Math.round(40 + rnd() * 900)) }) });
        }
        if (rnd() < 0.15) activity.push({ source_event_id: `a${++n}`, installation_id: inst.id, session_id: session, event_name: 'compaction', event_time: new Date(start), repo, attrs: sql.json({ trigger: 'auto', success: 'true' }) });
        if (rnd() < 0.1) activity.push({ source_event_id: `a${++n}`, installation_id: inst.id, session_id: session, event_name: 'api_error', event_time: new Date(start), repo, attrs: sql.json({ status_code: pick(['429', '529', '500']) }) });
        if (rnd() < 0.3) activity.push({ source_event_id: `a${++n}`, installation_id: inst.id, session_id: session, event_name: 'subagent_completed', event_time: new Date(start), repo, attrs: sql.json({ agent_type: pick(['Explore', 'general-purpose', 'Plan']) }) });
        if (repo) {
          const end = new Date(Math.min(now, start + 1800_000));
          const base = { installation_id: inst.id, session_id: session, repo, start_time: new Date(start), end_time: end };
          metrics.push({ ...base, source_key: `m${++n}`, name: 'lines_of_code.count', attrs: sql.json({ type: 'added' }), value: Math.round(rnd() * 400) });
          metrics.push({ ...base, source_key: `m${++n}`, name: 'lines_of_code.count', attrs: sql.json({ type: 'removed' }), value: Math.round(rnd() * 150) });
          if (rnd() < 0.5) metrics.push({ ...base, source_key: `m${++n}`, name: 'commit.count', attrs: sql.json({}), value: 1 + Math.round(rnd() * 2) });
          if (rnd() < 0.1) metrics.push({ ...base, source_key: `m${++n}`, name: 'pull_request.count', attrs: sql.json({}), value: 1 });
          metrics.push({ ...base, source_key: `m${++n}`, name: 'code_edit_tool.decision', attrs: sql.json({ tool_name: 'Edit', decision: rnd() < 0.9 ? 'accept' : 'reject' }), value: 1 + Math.round(rnd() * 6) });
          metrics.push({ ...base, source_key: `m${++n}`, name: 'active_time.total', attrs: sql.json({ type: 'user' }), value: Math.round(300 + rnd() * 1500) });
          metrics.push({ ...base, source_key: `m${++n}`, name: 'active_time.total', attrs: sql.json({ type: 'cli' }), value: Math.round(600 + rnd() * 2400) });
        }
      }
    }
    for (let i = 0; i < usage.length; i += 500) await sql`insert into usage_events ${sql(usage.slice(i, i + 500))}`;
    for (let i = 0; i < activity.length; i += 500) await sql`insert into activity_events ${sql(activity.slice(i, i + 500))}`;
    for (let i = 0; i < metrics.length; i += 500) await sql`insert into metric_points ${sql(metrics.slice(i, i + 500))}`;
    if (di === 0) for (const [li, cat] of (p.labels ?? []).entries()) {
      await sql`insert into activity_events (source_event_id, installation_id, session_id, event_name, event_time, attrs)
        values (${`l${++n}`}, ${inst.id}, null, 'prompt_label', ${new Date(now - (li + 1) * 0.7 * DAY)}, ${sql.json({ category: cat })})`;
    }
  }
  // Commits in GitLab: most by Claude-using teammates, a few by people not mapped yet.
  for (let c = 0; c < Math.round(p.perDay * 1.5); c++) {
    await sql`insert into git_commits (repo, sha, author_email, committed_at, additions, deletions)
      values (${pick(WORK)}, ${sha(`${p.email}${c}`)}, ${p.email}, ${new Date(now - rnd() * 28 * DAY)}, ${Math.round(rnd() * 300)}, ${Math.round(rnd() * 120)})`;
  }
}
for (let c = 0; c < 18; c++) {
  const repo = pick(WORK), email = pick(['contractor@agency.io', 'ops-bot@northwind.dev']), at = new Date(now - rnd() * 28 * DAY);
  // The first one always lands in the current window: the draw above shifts with the weekday (see `weekend`), and the
  // e2e mapping check needs an unmapped author inside the page's range on any date.
  await sql`insert into git_commits (repo, sha, author_email, committed_at, additions, deletions)
    values (${repo}, ${sha(`ext${c}`)}, ${c === 0 ? 'contractor@agency.io' : email}, ${c === 0 ? new Date(now - 3 * 3600_000) : at},
      ${Math.round(rnd() * 200)}, ${Math.round(rnd() * 80)})`;
}
// Captured content: a few made-up items per person's first device, as if capture had been on for a day.
const SAMPLES: [string, string, string | null, string | null, string | null][] = [
  ['prompt', 'Add pagination to the invoices endpoint and update the tests', null, null, 'gitlab.com/northwind/api'],
  ['command', 'pnpm test --filter api -- invoices', 'Bash', null, 'gitlab.com/northwind/api'],
  ['diff', '@@ -12,7 +12,9 @@ export async function listInvoices(q: Query) {\n-  return db.invoices.findMany();\n+  const take = Math.min(q.limit ?? 50, 200);\n+  return db.invoices.findMany({ take, skip: q.offset ?? 0 });\n }', 'Edit', 'src/invoices.ts', 'gitlab.com/northwind/api'],
  ['file_read', 'DATABASE_URL=[redacted]\nPORT=8080\nLOG_LEVEL=info', 'Read', '.env', 'gitlab.com/northwind/api'],
  ['output', '✓ invoices.test.ts (12 tests) 340ms\nTest Files  1 passed (1)', 'Bash', null, 'gitlab.com/northwind/api'],
  ['prompt', 'Write a cover letter for a senior frontend role at a fintech startup', null, null, 'github.com/tanvir-h/side-project'],
  ['error', 'Overloaded', null, null, null],
];
const firstDevices = await sql`select distinct on (person_id) id from installations order by person_id, id`;
const content: any[] = [];
for (const [di, dev] of firstDevices.entries()) {
  for (const [si, [kind, text, tool, path, repo]] of SAMPLES.entries()) {
    if (si === 5 && di !== 2) continue; // only Tanvir's cover letter
    content.push({ source_event_id: `c${++n}`, installation_id: dev.id, session_id: `demo-${di}`, kind, text,
      event_time: new Date(now - (di * 7 + si) * 37 * 60_000), repo, tool_name: tool, file_path: path, branch: repo ? 'main' : null, truncated: false });
  }
}
content.sort((x, y) => x.event_time - y.event_time); // ids follow arrival order, like real ingest
await sql`insert into content_events ${sql(content)}`;
await sql`update git_commits set message = 'Paginate invoices list', diff = ${'--- src/invoices.ts\n+++ src/invoices.ts\n+  const take = Math.min(q.limit ?? 50, 200);'}
  where sha in (select sha from git_commits order by committed_at desc limit 12)`;

await sql`insert into git_sync (project_id, repo, synced_until) values (1, ${WORK[0]}, ${new Date(now - 40 * 60_000)})`;

// Allowance meters per account: each has its own weekly reset and burn curve.
const METERS = [
  { id: ACCOUNTS.backend, weekStart: 4, weekRate: 0.66, fiveRate: 0.38 },   // ahead of the clock
  { id: ACCOUNTS.frontend, weekStart: 2, weekRate: 0.3, fiveRate: 0.12 },   // comfortable
  { id: ACCOUNTS.shared, weekStart: 6, weekRate: 0.55, fiveRate: 0.2 },     // nearly spent, resets tomorrow
];
for (const m of METERS) {
  const weekReset = new Date(now + (7 - m.weekStart) * DAY), fiveReset = new Date(now + 2.2 * 3600_000);
  for (let h = m.weekStart * 24; h >= 0; h -= 3) {
    const at = new Date(now - h * 3600_000);
    await sql`insert into quota_snapshots (account_id, meter_key, used_percentage, resets_at, first_observed_at, last_observed_at, source)
      values (${m.id}, 'seven_day', ${Math.min(100, Math.round((m.weekStart * 24 - h) * m.weekRate))}, ${weekReset}, ${at}, ${at}, 'statusline') on conflict do nothing`;
  }
  for (let min = 160; min >= 0; min -= 20) {
    const at = new Date(now - min * 60_000);
    await sql`insert into quota_snapshots (account_id, meter_key, used_percentage, resets_at, first_observed_at, last_observed_at, source)
      values (${m.id}, 'five_hour', ${Math.round((160 - min) * m.fiveRate)}, ${fiveReset}, ${at}, ${at}, 'statusline') on conflict do nothing`;
  }
}
// Enrolled before teams existed: shows up under "Not in a team yet" for leads to claim.
await sql`insert into people (name, created_at) values ('Farhan Ali', ${new Date(now - 3 * DAY)})`;
await sql`insert into audit_log (at, actor, action, details) values (${new Date(now - 40 * 60_000)}, 'system', 'git.sync', ${sql.json({ projects: 4, commits: 12 })})`;

// Seed one realistic unacknowledged guard alert (Tanvir on outside repo) for banner verification.
const [tanvirInst] = await sql`select i.id, p.id as pid, p.team_id from installations i join people p on p.id = i.person_id where p.name = 'Tanvir Hossain' limit 1`;
if (tanvirInst) {
  await sql`
    insert into admin_alerts (kind, severity, dedupe_key, team_id, person_id, installation_id, title, message, details, occurrences)
    values ('outside_blocked', 'critical', 'demo:outside_blocked:tanvir', ${tanvirInst.team_id}, ${tanvirInst.pid}, ${tanvirInst.id},
      'Blocked Tanvir Hossain — github.com/tanvir-h/side-project',
      'Blocked Tanvir Hossain (tanvir-mbp) on UserPromptSubmit: session in outside repository github.com/tanvir-h/side-project.',
      ${sql.json({ hook: 'UserPromptSubmit', reason: 'outside_repo', repo: 'github.com/tanvir-h/side-project' })}, 3)
    on conflict (dedupe_key) do nothing`;
}
console.log('seed-demo: done');
await sql.end();
