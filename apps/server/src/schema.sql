-- Idempotent schema; applied on every server start.
-- ponytail: no migration tool; add one when a change can't be expressed as "if not exists".

-- A teammate. Invites and devices hang off a person; the dashboard ranks people.
create table if not exists people (
  id bigserial primary key,
  name text not null,
  created_at timestamptz not null default now()
);

-- Replaced by invites (2026-11-12); dropping is a no-op once gone.
drop table if exists invitations;

-- Pre-approved invite: creating it is the owner's approval. Redeemed atomically up to max_uses.
create table if not exists invites (
  id bigserial primary key,
  secret_hash text unique not null,          -- sha256 of the whole ccm_inv_ token
  person_id bigint not null references people(id),
  max_uses int not null default 2,
  uses int not null default 0,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists installations (
  id bigserial primary key,
  name text not null,
  token_hash text unique not null,          -- sha256 of the monitoring credential
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  last_heartbeat_at timestamptz,
  applied_policy_revision int,
  capabilities jsonb not null default '{}',
  client_version text,
  queue_depth int not null default 0,
  dropped_count int not null default 0
);
alter table installations
  add column if not exists person_id bigint references people(id),  -- null only for pre-invite enrollments
  add column if not exists hostname text,
  add column if not exists os text,
  add column if not exists joined_ip text;
alter table invites
  add column if not exists target_installation_id bigint references installations(id);

create table if not exists credentials (
  id bigserial primary key,
  fingerprint text unique not null check (fingerprint ~ '^[0-9a-f]{64}$'), -- sha256 of setup token
  label text,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

create table if not exists credential_bindings (
  installation_id bigint not null references installations(id),
  credential_id bigint not null references credentials(id),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  primary key (installation_id, credential_id)
);

create table if not exists usage_events (
  id bigserial primary key,
  source_event_id text unique not null,     -- dedupe key for retried deliveries
  installation_id bigint not null references installations(id),
  credential_id bigint references credentials(id), -- null = unknown-auth bucket
  session_id text,
  prompt_id text,
  request_id text,
  agent_id text,
  parent_agent_id text,
  model text not null,
  event_time timestamptz not null,          -- original time; windows use this, never received_at
  received_at timestamptz not null default now(),
  input_tokens bigint not null,
  output_tokens bigint not null,
  cache_read_tokens bigint not null,
  cache_creation_tokens bigint not null,
  cost_usd numeric(12,6),
  duration_ms int
);
create index if not exists usage_events_event_time on usage_events (event_time);
alter table usage_events
  add column if not exists query_source text,
  add column if not exists effort text,
  add column if not exists speed text,
  add column if not exists repo text,
  add column if not exists entrypoint text;

-- Content-free activity (tool names, decisions, compactions, ...). attrs holds only allowlisted keys.
create table if not exists activity_events (
  id bigserial primary key,
  source_event_id text unique not null,
  installation_id bigint not null references installations(id),
  session_id text,
  event_name text not null,
  event_time timestamptz not null,
  repo text,
  attrs jsonb not null default '{}',
  received_at timestamptz not null default now()
);
create index if not exists activity_events_event_time on activity_events (event_time);

-- Written by the plugin's SessionStart hook; resolves credentials for events at query time,
-- so a binding that arrives after its first telemetry batch still attributes correctly.
create table if not exists session_bindings (
  session_id text primary key,
  installation_id bigint not null references installations(id),
  credential_id bigint references credentials(id), -- null = device stands in for the credential
  created_at timestamptz not null default now()
);

-- Hashed delivery keys for telemetry an administrator deleted, so buffered exports cannot bring it back.
create table if not exists deleted_telemetry (
  installation_id bigint not null references installations(id) on delete cascade,
  fingerprint text not null,
  primary key (installation_id, fingerprint)
);

-- One row per distinct account state; repeat observations only extend last_observed_at.
create table if not exists quota_snapshots (
  id bigserial primary key,
  meter_key text not null,
  label text,
  used_percentage numeric(5,2) not null,
  resets_at timestamptz not null,
  first_observed_at timestamptz not null,
  last_observed_at timestamptz not null,
  received_at timestamptz not null default now(),
  source text not null,
  observer_installation_id bigint references installations(id)
);

-- Every revision is kept; the table doubles as the policy audit log.
create table if not exists policies (
  revision serial primary key,
  data jsonb not null,
  created_at timestamptz not null default now()
);

-- Claude Code OTel metrics (delta temporality): commits/PRs/lines Claude made, edit decisions, active time.
create table if not exists metric_points (
  id bigserial primary key,
  source_key text unique not null,          -- installation + series + interval; exporter retries are no-ops
  installation_id bigint not null references installations(id),
  name text not null,
  session_id text,
  repo text,
  attrs jsonb not null default '{}',
  start_time timestamptz not null,
  end_time timestamptz not null,
  value double precision not null
);
create index if not exists metric_points_end_time on metric_points (end_time);

-- Every commit in the owner's GitLab group (server-side sync). No messages or diffs: counts only.
alter table people add column if not exists git_emails text[] not null default '{}';
create table if not exists git_commits (
  repo text not null,                       -- host/group/project, same shape as telemetry repos
  sha text not null,
  author_email text not null,
  committed_at timestamptz not null,
  additions int not null default 0,
  deletions int not null default 0,
  primary key (repo, sha)
);
create index if not exists git_commits_committed_at on git_commits (committed_at);
create table if not exists git_sync (
  project_id bigint primary key,
  repo text not null,
  synced_until timestamptz not null
);
-- GitHub repository ids are a different id space from GitLab project ids, so they get their own table.
create table if not exists github_sync (
  repo_id bigint primary key,
  repo text not null,
  synced_until timestamptz not null
);

-- Every admin, device and system action, newest first in the dashboard. Kept a year (main.ts).
create table if not exists audit_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  actor text not null check (actor in ('owner', 'device', 'system')),
  action text not null,
  person_id bigint,           -- no FK: entries outlive deleted people
  installation_id bigint,
  details jsonb not null default '{}'
);
create index if not exists audit_log_at on audit_log (at desc);

-- Owner's review of a flag ("talked to them", "expected"). Hides the flag for a week; it returns if the pattern continues.
create table if not exists flag_reviews (
  flag_key text primary key,
  note text not null default '',
  reviewed_at timestamptz not null default now()
);

-- Content the owner switched on (policy capture*): prompts, commands, tool input, errors, file contents, diffs.
-- Redacted on arrival (redact.ts); deleted after policy contentRetentionDays (cleanup in app.ts).
create table if not exists content_events (
  id bigserial primary key,
  source_event_id text unique not null,
  installation_id bigint not null references installations(id),
  session_id text,
  kind text not null,
  event_time timestamptz not null,
  repo text,
  tool_name text,
  file_path text,
  branch text,
  text text not null default '',
  truncated boolean not null default false,
  received_at timestamptz not null default now()
);
create index if not exists content_events_event_time on content_events (event_time desc);

-- GitLab commit message and diff, only while policy captureGitDetails is on; nulled after contentRetentionDays.
alter table git_commits add column if not exists message text;
alter table git_commits add column if not exists diff text;

-- Departments / teams and multi-admin RBAC (superadmin + team_lead).
create table if not exists teams (
  id bigserial primary key,
  name text not null,
  slug text unique not null,
  work_namespaces text[] not null default '{}',
  created_at timestamptz not null default now()
);

create table if not exists users (
  id bigserial primary key,
  email text unique not null,
  name text not null,
  password_hash text not null,
  role text not null check (role in ('superadmin', 'team_lead')),
  disabled_at timestamptz,
  created_at timestamptz not null default now()
);
-- Sign-in cookies issued before this are refused: bumped on a password change or OWNER_PASSWORD rotation.
alter table users add column if not exists sessions_valid_after timestamptz not null default '-infinity';
alter table users add column if not exists person_id bigint references people(id) on delete set null;

create table if not exists user_teams (
  user_id bigint not null references users(id) on delete cascade,
  team_id bigint not null references teams(id) on delete cascade,
  primary key (user_id, team_id)
);

alter table people add column if not exists team_id bigint references teams(id) on delete set null;
alter table invites add column if not exists created_by_user_id bigint references users(id) on delete set null;
alter table audit_log add column if not exists user_id bigint;

-- Persistent high-visibility alerts for superadmins and team leads (disabled plugin, blocked outside-repo, ghost burn, silent devices).
create table if not exists admin_alerts (
  id bigserial primary key,
  kind text not null,
  severity text not null check (severity in ('warn', 'critical')),
  dedupe_key text unique not null,
  team_id bigint references teams(id) on delete set null,
  person_id bigint references people(id) on delete set null,
  installation_id bigint references installations(id) on delete set null,
  title text not null,
  message text not null,
  details jsonb not null default '{}',
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  occurrences int not null default 1,
  last_notified_at timestamptz,
  acknowledged_at timestamptz,
  acknowledged_by_user_id bigint references users(id) on delete set null
);
create index if not exists admin_alerts_open on admin_alerts (acknowledged_at, last_seen_at desc);

-- Claude accounts (one per seat/login). Several teams' devices may share one; each account has its own 5h and weekly
-- allowance, so every meter, window and burn line is per account. account_key is sha256 of Claude Code's
-- user.account_uuid (OTLP), never the raw id or the email. A null account_id on a row means "Unattributed".
create table if not exists accounts (
  id bigserial primary key,
  label text not null,
  team_id bigint references teams(id) on delete set null, -- owner team; null = shared
  account_key text unique check (account_key ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);
alter table installations add column if not exists account_id bigint references accounts(id);   -- current account
alter table invites add column if not exists account_id bigint references accounts(id);         -- copied on enroll
alter table usage_events add column if not exists account_id bigint references accounts(id);    -- stamped at ingest
alter table quota_snapshots add column if not exists account_id bigint references accounts(id); -- stamped at ingest
-- One row per distinct state of ONE account (was global before accounts existed). Drops the old global unique
-- constraint whatever it is named; the per-account rule below is an index, so it never matches here.
do $$ declare c text; begin
  for c in select conname from pg_constraint where conrelid = 'quota_snapshots'::regclass and contype = 'u' loop
    execute format('alter table quota_snapshots drop constraint %I', c);
  end loop;
end $$;
create unique index if not exists quota_snapshots_state
  on quota_snapshots (account_id, meter_key, resets_at, used_percentage) nulls not distinct;
create index if not exists usage_events_account_time on usage_events (account_id, event_time);
-- More keys for one account. Devices sharing one setup token can still report different account ids (the id comes
-- from the Mac's own Claude login), so merging two detected rows keeps the merged-away key here.
create table if not exists account_keys (
  account_key text primary key check (account_key ~ '^[0-9a-f]{64}$'),
  account_id bigint not null references accounts(id) on delete cascade
);

-- Which commit emails a person's devices use, as SHA-256 of the lowercased email (never the email). Commit sync
-- hashes the author emails it already has and credits the person whose device reported the same hash.
create table if not exists person_email_hashes (
  person_id bigint not null references people(id) on delete cascade,
  email_hash text not null check (email_hash ~ '^[0-9a-f]{64}$'),
  installation_id bigint references installations(id) on delete set null,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  matched_email text, -- set when this hash credited an email automatically, so a later conflicting report can undo it
  primary key (person_id, email_hash)
);

-- One organization-wide join link, for plugins force-installed through Claude Code managed settings. Every device
-- holding it can join, so it never names a person: each device joins as a new person (named after the hostname)
-- that merges into the real person once the device's commit-email hash identifies them. Rotating it revokes the old one.
create table if not exists org_join_keys (
  id bigserial primary key,
  secret_hash text unique not null,          -- sha256 of the whole ccm_org_ token
  created_by text,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  uses int not null default 0,
  last_used_at timestamptz
);
create unique index if not exists org_join_keys_one_active on org_join_keys ((true)) where revoked_at is null;
alter table people add column if not exists from_org_key boolean not null default false; -- made by the org join link

-- When this server first shipped each plugin version, so a new release gets a day to auto-update before devices still
-- on the previous one show as Needs update (see expectedPluginVersion in app.ts).
create table if not exists plugin_releases (
  version text primary key check (version ~ '^\d+\.\d+\.\d+$'),
  first_seen_at timestamptz not null default now()
);
create index if not exists usage_events_installation_time on usage_events (installation_id, event_time);

-- Dashboard visibility is a read-time setting. The base tables still serve ingest, retention, and account meters.
create or replace function dashboard_repo_hidden(repo text) returns boolean
language sql stable as $$
  select coalesce(strpos(lower(repo), nullif(lower(current_setting('usage_monitor.repo_substring', true)), '')) > 0, false)
$$;

create extension if not exists pg_trgm;
create index if not exists usage_events_repo_search on usage_events using gin (lower(repo) gin_trgm_ops) where session_id is not null;
create index if not exists activity_events_repo_search on activity_events using gin (lower(repo) gin_trgm_ops) where session_id is not null;
create index if not exists metric_points_repo_search on metric_points using gin (lower(repo) gin_trgm_ops) where session_id is not null;
create index if not exists content_events_repo_search on content_events using gin (lower(repo) gin_trgm_ops) where session_id is not null;

-- Escape LIKE metacharacters so the configured substring keeps its literal meaning.
create or replace function dashboard_repo_pattern() returns text
language sql stable as $$
  select '%' || replace(replace(replace(lower(nullif(current_setting('usage_monitor.repo_substring', true), '')),
    chr(92), chr(92) || chr(92)), '%', chr(92) || '%'), '_', chr(92) || '_') || '%'
$$;

create or replace function maintain_dashboard_session_repos() returns trigger
language plpgsql as $$
declare
  delta_sql text;
  entry record;
begin
  delta_sql := case tg_op
    when 'INSERT' then 'select installation_id, session_id, repo, 1 as delta from new_events'
    when 'DELETE' then 'select installation_id, session_id, repo, -1 as delta from old_events'
    else 'select installation_id, session_id, repo, 1 as delta from new_events
          union all select installation_id, session_id, repo, -1 as delta from old_events'
  end;
  for entry in execute '
    select installation_id, session_id, lower(repo) as repo, sum(delta) as count_delta
    from (' || delta_sql || ') events
    where session_id is not null and repo is not null
    group by installation_id, session_id, lower(repo) having sum(delta) <> 0
    order by installation_id, session_id, lower(repo)'
  loop
    if entry.count_delta > 0 then
      insert into dashboard_session_repos (installation_id, session_id, session_hash, repo, event_count)
      values (entry.installation_id, entry.session_id, sha256(convert_to(entry.session_id, 'UTF8')), entry.repo, entry.count_delta)
      on conflict (installation_id, session_hash, repo)
      do update set event_count = dashboard_session_repos.event_count + excluded.event_count;
    else
      update dashboard_session_repos set event_count = event_count + entry.count_delta
      where installation_id = entry.installation_id and session_hash = sha256(convert_to(entry.session_id, 'UTF8'))
        and repo = entry.repo returning event_count into entry.count_delta;
      if entry.count_delta = 0 then
        delete from dashboard_session_repos
        where installation_id = entry.installation_id and session_hash = sha256(convert_to(entry.session_id, 'UTF8'))
          and repo = entry.repo;
      end if;
    end if;
  end loop;
  return null;
end
$$;

-- Backfill and install the write-side projection atomically. Future starts leave it in place.
do $$
declare
  source text;
begin
  if to_regclass('dashboard_session_repos') is not null then return; end if;
  lock table usage_events, activity_events, metric_points, content_events in share row exclusive mode;
  if to_regclass('dashboard_session_repos') is not null then return; end if;
  create table dashboard_session_repos (
    installation_id bigint not null,
    session_id text not null,
    -- OTLP session IDs can exceed the B-tree key size.
    session_hash bytea not null,
    repo text not null,
    event_count bigint not null check (event_count >= 0),
    primary key (installation_id, session_hash, repo)
  );
  insert into dashboard_session_repos (installation_id, session_id, session_hash, repo, event_count)
  select installation_id, session_id, sha256(convert_to(session_id, 'UTF8')), lower(repo), count(*) from (
    select installation_id, session_id, repo from usage_events
    union all select installation_id, session_id, repo from activity_events
    union all select installation_id, session_id, repo from metric_points
    union all select installation_id, session_id, repo from content_events
  ) events
  where session_id is not null and repo is not null
  group by installation_id, session_id, lower(repo);
  create index dashboard_session_repos_search on dashboard_session_repos using gin (repo gin_trgm_ops);

  foreach source in array array['usage_events', 'activity_events', 'metric_points', 'content_events'] loop
    execute format('create trigger dashboard_repos_on_insert after insert on %I
      referencing new table as new_events for each statement execute function maintain_dashboard_session_repos()', source);
    execute format('create trigger dashboard_repos_on_delete after delete on %I
      referencing old table as old_events for each statement execute function maintain_dashboard_session_repos()', source);
    execute format('create trigger dashboard_repos_on_update after update on %I
      referencing old table as old_events new table as new_events for each statement execute function maintain_dashboard_session_repos()', source);
  end loop;
end
$$;

create or replace view dashboard_hidden_sessions as
  select distinct installation_id, session_id from dashboard_session_repos
  where nullif(current_setting('usage_monitor.repo_substring', true), '') is not null
    and repo like dashboard_repo_pattern();

create or replace view dashboard_usage_events as
  select e.* from usage_events e
  where not dashboard_repo_hidden(e.repo) and not exists (
    select 1 from dashboard_hidden_sessions h where h.installation_id=e.installation_id and h.session_id=e.session_id
  );
create or replace view dashboard_activity_events as
  select e.* from activity_events e
  where not dashboard_repo_hidden(e.repo) and not exists (
    select 1 from dashboard_hidden_sessions h where h.installation_id=e.installation_id and h.session_id=e.session_id
  );
create or replace view dashboard_metric_points as
  select e.* from metric_points e
  where not dashboard_repo_hidden(e.repo) and not exists (
    select 1 from dashboard_hidden_sessions h where h.installation_id=e.installation_id and h.session_id=e.session_id
  );
create or replace view dashboard_content_events as
  select e.* from content_events e
  where not dashboard_repo_hidden(e.repo) and not exists (
    select 1 from dashboard_hidden_sessions h where h.installation_id=e.installation_id and h.session_id=e.session_id
  );
create or replace view dashboard_git_commits as
  select g.* from git_commits g where not dashboard_repo_hidden(g.repo);
create or replace view dashboard_audit_log as
  select a.* from audit_log a where not dashboard_repo_hidden(a.details->>'repo');
create or replace view dashboard_admin_alerts as
  select a.* from admin_alerts a where not dashboard_repo_hidden(a.details->>'repo') and not exists (
    select 1 from dashboard_hidden_sessions h where h.installation_id=a.installation_id and h.session_id=a.details->>'sessionId'
  );
