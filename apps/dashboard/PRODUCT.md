# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Superadmins monitor Claude Code usage across teams, manage shared Claude accounts and devices, and investigate issues. Team leads use the dashboard to monitor the accounts their teams own or use and investigate activity within their permitted teams. The landing dashboard is designed first for a superadmin checking allowance and reset times across accounts.

## Product purpose

Give admins an accurate view of Claude Code allowance, device reporting and activity. A superadmin should be able to see when each account next resets, identify which accounts may need attention and follow the evidence to the appropriate detail view.

## Capabilities and constraints

- Claude reports 5-hour and weekly allowance at the account level. Each account can reset at a different time. Team ownership and observed account usage are distinct relationships.
- Per-person allowance contributions use attributed API-price work as an estimate. API-price estimates can explain activity and are distinct from subscription billing.
- Readings can be current, stale, missing or expired. The dashboard relies on readings received from Claude Code or entered by an admin. Reset and observation timestamps have different meanings.
- The server enforces role and team scope. Team leads may see whole-account allowance for eligible shared accounts, while individual activity and details stay within their permitted teams.
- Device alerts, usage flags and setup tasks have separate sources and actions. Alerts can be acknowledged and flags can be marked reviewed.
