# Superadmin dashboard plan

## What the dashboard should answer

Which Claude accounts have allowance left, when does each reset, and which one should I look at first? Moeen chose allowance and resets as the first thing to see, compact rows for all accounts with issues first, and a short recent sessions preview.

Keep the existing Forest & Lichen palette, Archivo typography, dark and light modes, and sidebar. Make the account list the defining element of the screen. Use the existing color tokens for warnings and limits, with explicit status text and tabular numbers. The current scale of the meter cards suits an account detail view, where the admin has already chosen to investigate.

## What we observed

| Finding | Evidence | Design consequence |
| --- | --- | --- |
| Each account takes up two large cards plus a contributor list. Three seeded accounts already push the review queue below the session ledger. | Local Playwright demo captures and [dashboard layout](../apps/dashboard/src/Home.tsx) | Put one account on each row. Reveal its full meters, provenance and contribution estimates on demand. |
| The alert banner competes for attention with its count, headline, recurrence, message and three buttons. At 390 px, the message wraps into a narrow column beside the actions. | Desktop-dark and phone-light demo captures and [alert banner](../apps/dashboard/src/ui.tsx) | Make alerts a compact section with one link to the queue. Give critical incidents a short headline that can wrap across the content width. |
| The account filter changes the window used for analytics and the sessions query. It scopes meter history to the account, while most analytics and session rows still use team and time filters. Multiple accounts can also have different allowance-week dates. | [Analytics and range resolution](../apps/server/src/analytics.ts), [session query](../apps/server/src/sessions.ts) | Keep live allowance and historical team activity visibly separate. Keep the dashboard preview team-scoped with a named time range. |
| Alert lists are capped at 100. The server also returns the actual open count, while the dashboard banner uses the returned array length. | [Alerts endpoint](../apps/server/src/app.ts), [dashboard alert state](../apps/dashboard/src/App.tsx) | Use `unacknowledgedCount` for the queue total, and preserve the distinction between one open alert and its repeated occurrences. |

## Proposed first view

| Order | Region | Behavior |
| --- | --- | --- |
| 1 | **Claude account allowance** | Show the team scope and one row per account. Desktop columns are **Account**, **5-hour allowance**, **Weekly allowance** and **Status**. Each allowance cell pairs `% used` with its next reset. On a phone, place the two allowances under the account name, with the status beside it or on its own line. Surface a concise critical-alert link beside the title when needed, so incidents stay within reach even with many accounts. |
| 2 | **Alerts and follow-ups** | Show the open alert count and, when present, the top critical headline. **View alerts** opens the queue, where Inspect and Acknowledge already live. Put usage flags and setup links below it, with their own labels and actions. Keep this section immediately after the allowance list. |
| 3 | **Recent sessions** | Show the latest three sessions for the selected team scope in the last 7 days. Use person, start time, repository and effort. **View sessions** opens the existing full ledger in a detailed dashboard view, with its current effort, cost and outside-work filters. |

### Account rows

- Put accounts with a limit reached or a fresh projection of running out before reset first. Next show accounts with missing, stale or expired readings, then the rest in a stable order. Use the existing pace logic for projections and label the output **Projected to run out before reset**. Display data freshness before giving any projected status for a stale reading.
- Anchor the row to the account name and identify its owning team or **Shared** status. Name an unassigned account through the existing Claude accounts flow. Keep older unattributed readings visibly separate from named accounts.
- Let admins expand a row with an explicit **View allowance details** button. Reuse the existing meter charts, exact reset times, last observation, data source and estimated contributions there. Label the percentage **used**, and use a short countdown with an exact timestamp available at the same point. Keep accounted-for usage estimates and API-price estimates in detail views, with the existing qualifications.
- A missing reading displays **No reading yet**. A window that has rolled over displays **Awaiting a new reading** with the reset time. Stale readings show the last observation age beside the last reported percentage. Handle one unavailable window independently from the other.
- Keep all accounts discoverable in the same list, with no automatic pagination in the first pass. Show issue status on the affected window when the two windows disagree. On refresh, update row values without moving keyboard focus or collapsing a row the admin is reading.

### Scope and navigation

- Keep the team filter visible. Move dashboard-specific range controls to the detailed usage view. Keep the home preview on **Last 7 days**, so changing an account row or reading its reset cannot silently reframe team activity.
- Preserve incoming dashboard `?team=` and `?account=` links. On home, use the account parameter to focus and expand that row. Disclosure in the account list leaves the team-scoped preview alone. In the detailed view, label the real split between an account’s allowance history and team activity. Full account-scoped session and analytics filtering would need its own backend work.
- Use `#/dashboard?view=usage` for the full session ledger and deeper analysis, with a return to the account list. Link to existing People, Repositories, Models & cost and Audit views. Keep the allowance trend accessible from the account details or the detailed usage view.
- Use the condensed alert section on dashboard home. The existing global alert banner can continue serving the other routes. Keep the existing scope and permission checks on alert, flag, account and device actions.

## Delivery sequence

1. Restructure [Home.tsx](../apps/dashboard/src/Home.tsx) around account rows, alerts and the recent preview. Reuse [Meter.tsx](../apps/dashboard/src/Meter.tsx) for expanded details. Test this hierarchy with seeded data in both color schemes and at desktop and phone widths.
2. Update [App.tsx](../apps/dashboard/src/App.tsx) for dashboard-only toolbar, view state and alert placement. Use the existing alerts count and session endpoints. Keep `/api/dashboard/overview` sufficient to render the account list. Load the alert summary and preview independently, and request the full ledger and charts when the detailed view needs them. Check shared analytics dependencies such as repository search before changing when analytics is fetched.
3. Update [dashboard browser tests](../e2e/tests/dashboard.spec.ts) and run the existing Docker server and browser suites in CI. Include direct links, returning from detail, and role scoping. Run Hallmark's app-screen checks and verify the real rendered result at 1440 px and 390 px in both themes.

## Acceptance checks

- A superadmin can name the first account needing attention and state when its 5-hour and weekly windows reset within 10 seconds of opening a seeded dashboard. Test with Moeen using mixed readings and multiple accounts.
- A single account with healthy readings, many accounts, shared accounts, no accounts, stale or expired readings and partial API errors all have clear states. Use explicit messages for unavailable readings and failed alerts. Reserve zero and clear states for successful data responses.
- The account list appears while alerts or sessions are held back in a browser test. Loading placeholders preserve the region layout and respect reduced motion.
- A phone user can read both percentages, reset times and alert actions without horizontal page scrolling. Keyboard users can expand details, see focus, and return from investigation with the relevant context intact.
- The alert total agrees with the API above 100. A team lead cannot see another team's person-level activity. No aggregate percentage across Claude accounts is introduced.
