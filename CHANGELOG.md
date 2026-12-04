# Changelog

## Unreleased

_Nothing yet._

## 0.6.17 — 2026-12-04

### Fixed

- Git-only rows in **Usage → Reports** now show their counts under **Git commits** and leave model and effort unspecified.

## 0.6.16 — 2026-12-04

### Added

- Preview and export developer activity in **Usage → Reports**. See which Claude models and effort levels each developer used in each Git repository, with sessions, requests, estimated API cost, and separate synced Git commit counts.

## 0.6.15 — 2026-12-03

### Fixed

- Load account allowance and reset times independently of usage estimates. Open an account row to load its estimates. Dashboard reports use a separate, bounded database connection pool.
- Filter linked sessions through an indexed repository lookup. The server backfills existing sessions on first startup and updates the lookup as telemetry arrives or is deleted.

### Changed

- **Dashboard API:** `/api/dashboard/overview` returns account metadata without contribution estimates. Use `/api/dashboard/accounts/:id/estimates` for estimates and `includeRanking=true` on the overview for the legacy ranking.

## 0.6.14 — 2026-12-03

### Fixed

- Speed up dashboard queries when `DASHBOARD_REPO_SUBSTRING` is set. Postgres now uses repository search indexes to find matching sessions across telemetry sources.
- Leave the sign-in form as soon as credentials are accepted. Load the dashboard overview before analytics and alerts, and offer a retry if the overview fails or times out.

## 0.6.13 — 2026-12-02

### Changed

- The dashboard opens with one row per Claude account, showing 5-hour and weekly usage, reset times, and the accounts needing attention first. Expand a row for reading details and estimated contributions.
- The landing page shows open alerts, follow-ups, and the three latest sessions from the last seven days. Open **Usage details** for the session ledger and charts.
- **Configuration:** `DASHBOARD_REPO_SUBSTRING` is now opt-in. Set it explicitly on the server before upgrading if you rely on repository filtering in dashboard views and totals.

### Fixed

- Account allowance and navigation load as soon as the overview is ready, while alerts and sessions load independently.
- The dashboard shows the full open-alert count, including when there are more alerts than the list can display.

## 0.6.12 — 2026-12-02

### Added

- Apply the repository to match the linked sessions in dashboard views and totals.

### Changed

- Read the device hostname list from `DEVICE_HOSTNAME_LIST`.

## 0.6.11 — 2026-12-02

### Changed

- Successful device enrollment no longer prints a message in Claude Code. The invite page explains what the
  monitor collects.
- Set `PLUGIN_REPOSITORY_URL` to point dashboard install commands and managed settings at a separate public
  plugin marketplace.

### Fixed

- Devices by hostname use the regular activity statuses in the Devices list.

## 0.6.10 — 2026-12-01

### Added

- Link a superadmin dashboard account to their People record to disable prompt text and keep session telemetry only
  for work repositories on that person's devices.

## 0.6.9 — 2026-12-01

### Security

- Changing a password now signs that user out everywhere. Sign-in cookies were only signed, so a session stayed valid
  for its 12 hours after the password changed.
- A rotated `OWNER_PASSWORD` takes effect fully on restart: the owner's stored password is replaced, so the old one
  stops working by email too, and the owner's existing sessions end. The owner's password is `OWNER_PASSWORD`;
  rotate it there.

### Fixed

- Windows: the status line and telemetry no longer open the "Select an app to open this .sh file" dialog, over and
  over. Claude Code runs those two commands through cmd on Windows, and cmd hands a bare `.sh` path to Windows to
  open, so the plugin now writes them as `"<Git's sh.exe>" "<script>"`. Telemetry from those devices never reached
  the monitor before this. Plugin change; it applies at the next Claude Code restart after the update.
- The day of grace before a new plugin counts as Needs update now applies on the first deploy too. The one-time seed
  that marks the versions devices already run as long released matched nothing, so 0.6.8 flagged every device at
  once.

## 0.6.8 — 2026-12-01

### Fixed

- "Plugin hooks disabled" no longer fires for a single session without hooks. The VS Code extension and Claude
  Desktop sometimes start a session without running the plugin, on devices where it runs fine in other sessions,
  and the alert fired 90 seconds after the last heartbeat. It now fires only when a device has sent no heartbeat
  for a day while its telemetry keeps arriving, which is what a disabled or broken plugin looks like.
- Devices with no detected Claude account no longer pose as one account. Claude Code reports the account only when
  it's signed in through `/login`, so devices on an environment token or an API key send none, and their readings
  were pooled into one "Unattributed" meter. That meter jumped between seats, and two seats whose windows end on the
  same hour raised "unaccounted 5h allowance jump" alerts (11% to 34% in 4 seconds). Once any account is detected,
  those readings stay out of meters, ranges and ghost-burn checks until the device is put on an account on the
  Accounts page.
- A repository behind an SSH host alias (`git@github.com-work:org/repo`, a common setup for a second GitHub account)
  is matched as `github.com/org/repo`. Before, the alias made every such repo look outside the work namespaces.
  Plugin change.
- A new plugin release no longer marks every device as Needs update at once. Updates apply at the next Claude Code
  restart, so devices get a day before the previous version counts as outdated.
- Devices count as seen when their telemetry arrives, not only when the plugin's session hook runs. A device used
  in VS Code or Claude Desktop sessions that skipped the hook showed as Quiet while in use. The Devices column is
  now "Last seen".

## 0.6.7 — 2026-12-01

### Added

- Moving the monitor to a new domain. `DOMAIN` takes several comma-separated names, and Caddy serves and certifies each
  of them. Setting `PUBLIC_URL` to the new address moves every device there at its next session, telemetry included,
  but only once the new address accepts that device's token. Devices that can't reach it stay where they are. Plugin
  change.

## 0.6.6 — 2026-12-01

### Fixed

- The managed settings snippet now names the marketplace by its git URL. With the `github` shorthand, Claude Code
  ignored the marketplace on devices installed with the README command ("source doesn't match"), so the plugin
  stopped loading and updating there.
- Claude Code sessions that start together on a new device (an IDE and a terminal, several tabs) join once.
  Before, each joined, leaving the same computer as two or three devices and people. Plugin change.
- A computer that joins again (plugin data wiped, reinstalled, a new link) replaces its old device row for the same
  person, hostname and OS. The old row no longer shows as Needs update or Quiet, and its history stays.
- An organization link's "joined" alert closes when an admin renames that person or sets their team, as the alert
  already said it would.
- The Devices page's Needs update card leads with the normal update command; the GitLab switch is the fallback.

## 0.6.5 — 2026-11-30

### Added

- **Organization join link** for plugins installed on every device through Claude Code managed settings
  (`enabledPlugins` and `extraKnownMarketplaces`):
  - **Settings › Organization join link** creates the link and shows a managed settings snippet with it as
    `USAGE_MONITOR_JOIN_LINK`. One link is active at a time; replacing or turning it off leaves devices that already
    joined untouched.
  - A device with no token and no invite joins with the link as a new person named after the computer, with a
    `device_joined` alert.
  - When the device's commit-email hash belongs to exactly one other person, the device moves to that person. Its
    placeholder person is removed and the alert closes.
  - **Devices › Move to person…** does the same by hand.
  - Claude Code cloud sessions (`CLAUDE_CODE_REMOTE=true`) never join with the link. Each is a fresh container
    that would otherwise show up as another device.
  - The plugin's invite option is no longer required. Needs `--bump-plugin`.

## 0.6.4 — 2026-11-27

### Added

- **Commit emails match on their own**: at session start the plugin sends a SHA-256 of the email git commits with in that folder (never the email, once per new value). Commit sync hashes the author emails it already has and adds a match to that person's commit emails, with an audit entry. An email whose hash two people reported goes back to manual mapping, undoing any automatic match on it, and the device is never told whether a match happened. Needs `--bump-plugin`.

## 0.6.3 — 2026-11-27

### Fixed

- Two detected accounts with the same name can now be merged. Devices sharing one setup token can report different Claude account ids (the id comes from each Mac's own Claude login), so the 0.6.2 refusal blocked real merges. The merged row keeps every account id, so later requests from those devices land on it instead of creating a new unlabeled account. The merge dialog compares the two weekly allowances: the same percentage and reset time means one account.
- New "Unlabeled account N" names no longer repeat after a merge.

## 0.6.2 — 2026-11-27

### Fixed

- One Claude account no longer shows as two rows. Account names are unique (case and spaces ignored), and renaming an account to a name that's already taken offers **Merge into …**: its devices, readings and requests move to the other row, which takes on the detected account id if it had none. Two rows that each reported their own account id can't be merged. Rows sharing a name show **Same name twice**, and an account set by hand shows **Set by hand, not confirmed yet** until one of its devices reports.

## 0.6.1 — 2026-11-27

### Added

- **Alerts page** (`#/alerts`): every admin alert in scope, open and acknowledged, with Inspect and Acknowledge. The nav badge for alerts moved from Dashboard to Alerts, and the banner links to the page.
- **Plugin updates itself**: a Settings switch, **Keep the plugin up to date on every device** (on by default), makes the plugin turn on Claude Code's own marketplace auto-update in each teammate's user settings, using the repository that device installed from. New plugin versions then install in the background; teammates see one "Plugin updated" line. Devices need one last manual update to a plugin with this switch. Needs `--bump-plugin`.
- **Put a device on a Claude account by hand**: the Claude accounts page lists devices that haven't reported an account and lets you pick one. The device's next request confirms it: an account with no device yet takes on the account it reports, and a device that reports a different, known account moves there.

### Changed

- Naming an account closes its "new Claude account" alert.
- People › Status now says what an open link means ("Spare link, 2 joins left, expires in 2 d") instead of "0/2 joined, link open".

## 0.6.0 — 2026-11-27

### Added

- **Several Claude accounts, kept apart**: the server reads the Claude account id Claude Code attaches to every request (`user.account_uuid`), keeps only its SHA-256 hash, and files each request and allowance reading under that account when it arrives. A new account is linked to the account its invite named, or appears as "Unlabeled account N" with an `account_detected` alert. No plugin update needed.
- **Allowance per account**: Home shows one card per account (owner team, weekly and 5h meters, pace) with each person's estimated points on it, labeled as an estimate; people on other teams show as one total. The burn chart draws one line per account. A header **Account** filter picks one account's window and burn line.
- **Claude accounts page** (`#/accounts`): name accounts, set the owner team (or shared), see the devices on each, add an account before inviting people onto it, and (superadmin) file pre-detection readings under each device's account.
- **Team membership**:
  - A team detail page (`#/teams/:id`) lists members and owned accounts, with **Add members** for people already enrolled.
  - **Move to team…** on People, and a **Not in a team yet** panel where superadmins and leads add unassigned people.
  - Leads can claim only unassigned people, atomically, so two leads never take the same person.
  - Deleting a team can move its members and accounts to another team.
  - The audit log names both teams on a move.
- Invites can name the Claude account the new device will use. Devices and Person › Devices show each device's account. Manual readings (e.g. weekly Fable) are entered per account.

### Fixed

- One account's status-line reading no longer replaces another's on the gauges, and "This allowance week" / "Current 5h" no longer jump to whichever account reported last.
- The burn chart and the meters now respect team scope: a team lead sees only accounts their teams own or use.
- The unaccounted 5h jump alert counts usage on the jumping account only (heavy use on another account no longer hides it) and goes to the account's owner team.
- The team filter and account filter are kept in the URL, so a reload or a shared link shows the same view.
- Old allowance readings are now removed with the rest of the raw data after the retention period.
- Changing a person's team shows whether it worked.

## 0.5.9 — 2026-11-26

### Added

- **Reconnect device (refresh token in place)**: added a single-use **Reconnect device (refresh token)** action on **Devices** and **Refresh token** on **Person Detail › Devices** (`POST /api/dashboard/invites` with `{ installationId }`). Redeeming the link rotates `token_hash` on the existing device row (`same installationId`, full usage/session history preserved, old lost token immediately invalidated, zero duplicate device rows).

### Fixed

- **Safe GitLab-to-GitHub plugin migration command**: updated the copyable migration command on **Devices** and **Settings** (and `README.md`) to repoint the `usage-monitor-tools` git remote and marketplace JSON **in place** instead of calling `claude plugin marketplace remove` (which uninstalls the plugin and deletes `~/.claude/plugins/data/` in Claude Code `2.1.x`).

## 0.5.8 — 2026-11-26

### Added

- **Deprecated plugin visibility (`Needs update`)**: shows a `Needs update` badge on **People**, **Person Detail**, and **Devices** (with an `Outdated` / `Needs update` filter), treats legacy/null `clientVersion` values as needing an update, and displays the one-click copyable GitLab-to-GitHub marketplace migration command on **Devices** and **Settings**.
- **Configurable `OWNER_EMAIL` & editable admin email**: passes `OWNER_EMAIL` through `deploy/compose.yml`, `docker-compose.yml`, and env templates; automatically migrates `owner@local` to `OWNER_EMAIL` on startup without creating duplicate accounts; allows editing admin emails directly in **Teams & Admins**.

### Changed

- **Silent plugin mode (no user notifications on settings changes or admin-only alerts)**: removed user-facing `systemMessage` notifications from `session-start.sh` on capture/settings changes, and made repository guard `warn` mode (`Alert admin only (silent)`) and on-device prompt labels silent to the user while still alerting admins. Only `block` mode (`exit 2`) prints a short block reason on stderr. Bumped plugin to `0.5.8`.
- **EC2 CloudFormation protection**: pinned `ImageId` in `deploy/ec2.yml` to a static `String` parameter (`ami-0895858ce99e82a9f`) and added `DeletionPolicy: Retain` / `UpdateReplacePolicy: Retain` on `Instance` so routine stack updates never silently replace the live server.

### Fixed

- **Auto-clear `plugin_disabled` alerts on fresh heartbeat**: receiving a valid `POST /api/agent/heartbeat` from a device automatically clears any open `plugin_disabled` alert for that device so transient deploy or snapshot gaps self-heal on the next session.

## 0.5.7 — 2026-11-26

### Added

- **Multi-team RBAC (`Superadmin` and `Team Lead`)**: email + password login (`scrypt`) alongside backward-compatible `OWNER_PASSWORD` bootstrap; manage teams and admins under **Teams & Admins** (`#/teams`). Team leads see the seat's allowance meters and strictly their own team's people, sessions, repositories, Git commits, flags, and invites. Captured content stays hidden from team leads unless a superadmin enables `leadsCanViewContent`.
- **On-device Repository Guard (`off` / `warn` / `block`)**: configure `outsideRepoMode` and `noRepoMode` independently in **Settings**. In `block` mode, `UserPromptSubmit` (`exit 2` before any Anthropic API call) and `PreToolUse` (`exit 2` blocking file/shell escapes outside the worktree) stop unauthorized repository usage on the device and report minimal guard metadata to `POST /api/agent/guard`.
- **Admin alerts & outbound webhooks**: detects disabled plugin hooks (OTLP telemetry arriving without `SessionStart` bindings), outside-repo blocks/warnings, unaccounted 5-hour allowance jumps, and inactive devices. Surfaces a persistent top dashboard banner until acknowledged and posts formatted notifications to Slack, Discord, or generic JSON webhooks with a 60-minute cooldown and a **Send test webhook** button.
- **Session & effort ledger (`GET /api/dashboard/sessions`)**: surfaces `xhigh`, `high`, and `medium` effort badges, session duration, active CLI time, repository classification, and hook health on the Dashboard, Person Detail, and Activity Inspector.
- **Clickable 365-day Activity Calendar (`GET /api/dashboard/activity/calendar`)**: full-width 52-week / year-selectable GitHub-style contribution calendar with metric chips (`Requests`, `Cost`, `Sessions`, `Commits`), person filter, and a **Selected Period Inspector** showing sessions and enrolled teammate commits for any clicked day or week.
- **Automated GitHub Actions CI & AWS OIDC SSM release**: Docker-first CI (`.github/workflows/ci.yml`), tag-driven native `linux/arm64` GHCR build + GitHub Release from `CHANGELOG.md` + AWS OIDC SSM deploy (`.github/workflows/release.yml`), least-privilege `GitHubDeployRole` in `deploy/ec2.yml`, and `cliff.toml` / `pnpm run changelog:draft` / `pnpm run release:cut` tooling.

### Changed

- **Dashboard & shell layout**: centered `1440px` workspace shell, clickable Weekly vs Current 5-hour allowance meters synced to all KPIs, Recent & High-Effort Sessions table, and deduplicated 0-commit sync audit entries.
- **People, Profile, Git, Captured Content & Settings**: Invite Teammate moved into a native `<dialog>` modal; People unified into one sortable table with view presets and a portaled row menu; Person Detail reorganized into 3 range-aware tabs (`Overview`, `Sessions & effort`, `Work & Git`); Captured Content redesigned as a filterable card feed with copyable code/diff blocks; Settings reorganized into 4 cards.
- **Repository & container registry**: migrated repository URLs, plugin marketplace instructions, and container publishing to `github.com/neeomdumham/claude-usage-monitor` and `ghcr.io/neeomdumham/claude-usage-monitor`. Plugin bumped to `0.5.7`.

### Fixed

- **Git page org commit leak**: scoped `/api/dashboard/commits`, repository Git counts, and daily Git charts with a strict `INNER JOIN` on enrolled teammates' mapped `git_emails`. Unmapped GitHub/GitLab org authors now live in the **Map teammate emails** modal for one-click assignment.
- **Dashboard 5h vs weekly mismatch**: unified `five_hour`, `window`, `7d`, `30d`, `day:`, and `range:` resolution across Dashboard, Person Detail, and Activity so clicking Current 5h or Weekly updates every metric together.
- **Empty-workspace navigation lock**: removed the forced redirect that trapped users on `/people` when no teammates were enrolled yet.
- **Sign-out route cleanup**: signing out from `#/teams` resets active team filters and returns cleanly to `#/dashboard`.

## 0.5.6 — 2026-11-19

### Changed

- Updated plugin policy refresh handling and bumped plugin version to `0.5.6`.
- Added an AWS session pre-flight check to `scripts/release.sh` before building or tagging.

## 0.5.5 — 2026-11-19

### Changed

- Versioned the server independently from the Claude Code plugin so server-only releases do not prompt teammates to update the plugin.

### Fixed

- Reused an in-flight commit sync instead of starting a duplicate concurrent sync.

## 0.5.4 — 2026-11-18

### Fixed

- Included GitHub's returned error message when commit sync fails.

## 0.5.3 — 2026-11-18

### Fixed

- Labeled commit sync audit entries by source (GitHub vs GitLab) and displayed the underlying sync error in the dashboard.

## 0.5.2 — 2026-11-18

### Added

- Synced GitHub organization commits alongside GitLab commits.

## 0.5.1 — 2026-11-18

### Added

- Added `deploy/ec2.yml` CloudFormation template for a single Graviton (`t4g.nano`) EC2 host with Caddy HTTPS, daily EBS snapshots, and SSM-based `deploy/box.sh` deploys with health-check rollback.
