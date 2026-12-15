# Workspace step 3: Schedule with Outlook sync Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Schedule tab that shows each day's ServiceMinder jobs, meetings and tasks due, with meetings synced both ways with each manager's own Outlook calendar.

**Architecture:** Each manager taps "Connect Outlook" once (Microsoft sign-in, delegated permission `Calendars.ReadWrite` + `offline_access`). Two edge functions: `hub-outlook-auth` (start sign-in, take the callback, store the refresh token server-side only) and `hub-outlook-sync` (every 10 minutes by pg_cron, and right after a manager adds or edits a meeting). Meetings live in `hub_meetings`; Outlook is the calendar of record for anything that came from Outlook, Hero HQ for anything made in Hero HQ, and the later edit wins on a clash.

**Tech Stack:** Supabase Postgres + RLS + pg_cron + Edge Functions (Deno), Microsoft Graph v1.0 (`/me/calendarView/delta`, `/me/events`), vanilla JS PWA.

**Spec:** docs/superpowers/specs/2026-12-15-boards-workspace-design.md (step 3), changed by Tim on 2026-12-15: meetings sync with Outlook (was a non-goal); each manager signs in (not a tenant-wide admin app).

## Global Constraints
- Managers and admins only. Techs never see the Schedule or any meeting.
- Refresh tokens never reach the browser: stored in `hub_private` (not exposed by the API), read only by the edge functions with the secret key.
- Customer details from jobs follow the existing jobs card (name, street, service). No phone numbers.
- Same look rules as steps 1 and 2. Version bump in the 4 files.
- Migration shown to Tim, rolled-back test first, applied only with his OK at his desk.

## One-time setup Tim (or whoever owns the Microsoft 365 account) does
An app registration in Microsoft Entra (portal.azure.com > App registrations > New). About 10 minutes; I write the click-by-click steps.
- Redirect URI: `https://nppnaqupnfxxfbnihcoy.supabase.co/functions/v1/hub-outlook-auth/callback`
- Delegated permissions: `Calendars.ReadWrite`, `offline_access`, `User.Read`
- A client secret, pasted into Supabase function secrets as `MS_CLIENT_ID`, `MS_CLIENT_SECRET`, `MS_TENANT` (the Window Hero tenant id, or `common`).
- Risk: if the Microsoft 365 tenant blocks users from consenting to apps, an admin has to click "Grant admin consent" once. I'll find out on the first sign-in.

## Data (Task 1)
```
hub_meetings
  id uuid pk, owner uuid (whose calendar), title text (1-200), starts_at timestamptz, ends_at timestamptz,
  all_day bool, place text null, people uuid[] (Hero HQ managers invited), project_id uuid null -> hub_projects,
  outlook_id text null, outlook_change text null (changeKey), source text ('hq' | 'outlook'),
  deleted bool default false, updated_at timestamptz
  unique (owner, outlook_id)
hub_private.outlook_links
  user_id uuid pk, ms_email text, refresh_token text, delta_link text, status text ('ok' | 'expired' | 'error'), last_sync timestamptz, last_error text
public view hub_outlook_status (user_id, ms_email, status, last_sync) for the app, own row only
```
RLS: a manager reads meetings they own or are in `people`; writes go through RPCs `hub_meeting_save(...)`, `hub_meeting_delete(id)` (owner only). Reminders: a pg_cron job every minute queues a `hub_notifications` row 15 minutes before a meeting for the owner and people (push goes through the existing hub-push trigger).

## Tasks
### Task 1: Migration + rolled-back DB test
Tables, view, RLS, RPCs, reminder job. Test: owner and invited manager read; another manager can't; tech can't; only owner edits; reminder fires once.

### Task 2: `hub-outlook-auth` edge function
`GET /start` (signed-in manager) returns the Microsoft sign-in URL with a signed `state`. `GET /callback` exchanges the code, stores the refresh token, redirects back to Hero HQ with "Outlook connected". `POST /disconnect` drops the link. Tests: state tampering refused, a tech refused.

### Task 3: `hub-outlook-sync` edge function
Per linked manager: refresh the access token (save the new refresh token), pull `/me/calendarView/delta` for yesterday to 30 days out, upsert into `hub_meetings` (source 'outlook'), mark removed ones deleted. Push Hero HQ meetings without an `outlook_id` (POST `/me/events`), and edits/deletes since last sync (PATCH/DELETE). A 401 on refresh sets status 'expired' and Hero HQ shows "Reconnect Outlook". Runs by pg_cron every 10 minutes and on demand after a save. Unit tests on the merge rules with Graph responses faked.

### Task 4: Schedule tab
Fourth tab. Day strip (Mon to Fri only, this week and next; no Saturday or Sunday, per Tim), then the day's agenda in time order: jobs (from `hub_sm_jobs`), meetings, then tasks due that day. "New meeting" sheet: title, date, start, length, place, who's coming (managers), project. Tap a meeting to edit or delete. Empty day: "Nothing scheduled. Tap New meeting to add one." Phone: one column. Desktop: day strip on top, agenda left, the week's meetings count right.

### Task 5: Connect Outlook and Today
"Connect Outlook" on the Schedule tab until connected, then a small "Outlook connected, synced 3 min ago" line with Disconnect. Expired: "Reconnect Outlook". Today: the phone's schedule card and the desktop week chips include meetings.

### Task 6: Tests, version, preview
UI tests with a faked sync, model tests for the agenda order, version bump, draft PR, Tim tests on his phone after the app registration is in.

## Review Focus
- Daylight saving and all-day events (all-day shows at the top, not at midnight).
- A meeting edited in both places between syncs (later edit wins, nothing duplicated).
- A manager disconnects: their Outlook meetings disappear from Hero HQ; Hero HQ meetings they made stay.
- Recurring Outlook meetings (calendarView expands them into single days; edits to one day only).
- Token expiry after 90 days of no use: status flips to expired, nobody sees an error page.

## Not in this step
Room booking, Teams links, other people's free/busy, syncing tasks into Outlook.
