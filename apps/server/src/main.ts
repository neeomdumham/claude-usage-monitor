import { existsSync } from 'node:fs';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import postgres from 'postgres';
import { checkInactiveDevices, cleanup, createApp, currentPolicy, migrate } from './app.ts';
import { syncOwnerPassword } from './auth.ts';
import { githubConfig } from './github.ts';
import { gitlabConfig } from './gitlab.ts';
import { gitConfigured, runGitSync } from './gitsync.ts';

const env = (k: string) => {
  const v = process.env[k];
  if (!v) throw new Error(`missing env ${k}`);
  return v;
};

const databaseUrl = env('DATABASE_URL');
const connection = { 'usage_monitor.repo_substring': process.env.DASHBOARD_REPO_SUBSTRING?.trim() || '' };
const sql = postgres(databaseUrl, { onnotice: () => {}, connection });
await migrate(sql);
const reportSql = postgres(databaseUrl, {
  max: 2,
  connection: { ...connection, statement_timeout: 10_000, max_parallel_workers_per_gather: 0 },
});
const ownerPassword = env('OWNER_PASSWORD');
const ownerEmail = process.env.OWNER_EMAIL?.trim() || 'owner@local';
await syncOwnerPassword(sql, ownerPassword, ownerEmail);

const git = { gitlab: gitlabConfig(), github: githubConfig() };
const ignoredDeviceHostnames = (process.env.DEVICE_HOSTNAME_LIST ?? '').split(',')
  .map((hostname) => hostname.trim().toLowerCase()).filter(Boolean);
const app = createApp({
  sql,
  reportSql,
  ownerPassword,
  ownerEmail,
  sessionSecret: env('SESSION_SECRET'),
  secureCookies: process.env.SECURE_COOKIES !== 'false',
  git,
  allowDangerousActions: process.env.SADMIN_ALLOWED_DANGEROUS_ACTION === 'true',
  ignoredDeviceHostnames,
  pluginRepositoryUrl: process.env.PLUGIN_REPOSITORY_URL,
  publicUrl: process.env.PUBLIC_URL?.trim().replace(/\/+$/, '') || undefined,
});

const dist = process.env.DASHBOARD_DIST ?? new URL('../../dashboard/dist', import.meta.url).pathname;
if (existsSync(dist)) {
  app.use('/*', serveStatic({ root: dist }));
  app.get('/*', serveStatic({ path: `${dist}/index.html` }));
}

// Raw-event retention & inactive-device checks from owner policy.
setInterval(() => cleanup(sql).catch(console.error), 3600_000);
setInterval(() => currentPolicy(sql).then(({ data }) => checkInactiveDevices(sql, fetch, data, ignoredDeviceHostnames)).catch(console.error), 3600_000);

// Hourly commit sync (GitLab group and/or GitHub organization), when configured.
if (gitConfigured(git)) {
  const sync = () => currentPolicy(sql)
    .then(({ data }) => runGitSync(sql, git, fetch, data.retentionDays, 'system', data.captureGitDetails)).then((r) => console.log('git sync', r)).catch((e) => console.error('git sync failed', e.message));
  sync();
  setInterval(sync, 3600_000);
}

const port = Number(process.env.PORT ?? 8787);
serve({ fetch: app.fetch, port });
console.log(`server on :${port}`);
