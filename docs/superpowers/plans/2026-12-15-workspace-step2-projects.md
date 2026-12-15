# Workspace step 2: Projects and goals Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the Workspace real projects (any task can belong to one) and monthly goals, shown on a new Projects tab and on Today.

**Architecture:** Two new tables (`hub_projects`, `hub_goals`) and one new column (`hub_board_items.project_id`). Writes go through SECURITY DEFINER RPCs like the rest of Boards. The Workspace loads projects and goals with its other data and renders the Projects tab itself, replacing the old board view in that tab. Lists stay as they are.

**Tech Stack:** Vanilla JS PWA (HeroHub_v104), Supabase Postgres + RLS, Playwright UI tests with the fake HubDB.

**Spec:** docs/superpowers/specs/2026-12-15-boards-workspace-design.md (step 2), changed by Tim's pick on 2026-12-15: projects are real records, not lists.

## Global Constraints

- Workspace users: any manager or admin (`hub_is_manager()`). Techs: no access.
- Look: Hero blue #0074BA, app light/dark theme, sentence case, no pills, flat (no gradients, glows, dot grids, coloured side bars over 1px).
- Plain language in all copy. No em dashes.
- Migration is shown to Tim and tested in a rolled-back transaction before it touches the live DB. Applied only after his OK, at his desk.
- Version bump in index.html, service-worker.js, tv.html, js/asset-scan.js (8.76.101 -> 8.76.102+).
- Files: migration `docs/migrations/20261215170000_workspace_projects.sql`, DB test `tests/workspace/projects-db-test.sql`.

## Data (Task 1)

```
hub_projects
  id uuid pk default gen_random_uuid()
  name text not null (1-80 chars)
  owner uuid not null default auth.uid()      -- the lead
  members uuid[] not null default '{}'        -- who's on it
  due date null
  status text not null default 'active'  check in ('active','done','archived')
  created_by uuid default auth.uid(), created_at, updated_at

hub_board_items.project_id uuid null references hub_projects(id) on delete set null
  + index on project_id

hub_goals
  id uuid pk, title text not null (1-80), month date not null (first of month),
  target numeric not null > 0, current numeric not null default 0,
  unit text null ('$', 'jobs', ...), source text not null default 'manual',
  created_by, created_at, updated_at
```

RLS: managers can read both tables. No direct insert/update/delete; all writes through RPCs:
- `hub_project_save(p_id uuid, p_name text, p_owner uuid, p_members uuid[], p_due date, p_status text) returns uuid` (insert when p_id is null). Any manager may create; only the owner, the creator or an admin may edit.
- `hub_project_delete(p_id)`: owner, creator or admin. Tasks keep living, their project_id goes null.
- `hub_goal_save(p_id, p_title, p_month, p_target, p_current, p_unit) returns uuid`, `hub_goal_delete(p_id)`: any manager.
- `hub_board_set` gains `p_field = 'project'` (value: project uuid or null). Same edit rule as other fields; checks the project exists and is not archived.

DB test (rolled back): manager creates project, tags own item, non-owner cannot edit someone else's project, tech is refused everywhere, deleting a project clears project_id, goal save validates target > 0.

## Tasks

### Task 1: Migration + DB test
Write the migration and test above, run the test in a rolled-back transaction, show Tim. Apply only after his OK.

### Task 2: Model
`workspace-model.js`: `toProjects({projects, tasks, today})` returns per project `{id, name, owner, members, due, status, total, done, late, open, newCount, nextDue, pct}`; tasks carry `projectId`. Model tests in `tests/workspace/model-test.js`: progress = done/total, late = open with due < today, a project with no tasks shows 0%.

### Task 3: Task screen Project picker
Task sheet row "Project" with a picker (active projects, plus "No project" and "New project"). Writes through `hub_board_set(item,'project',...)`. Rows and the week chips show nothing new (keeps them clean); Tasks "By list" switch gains "By project".

### Task 4: Projects tab
Replaces the old board view in the Projects tab.
- Top: this month's goals as bars (title, current of target, unit), tap to edit, "Add goal".
- Below: a card per active project: name, lead, due date, progress bar (done / on track / late, same three parts as Today), team avatars, late count, new count. "New project" button.
- Tap a project: its task list (By date order) with "Add task" pre-tagged, an edit button (name, lead, team, due, mark done, delete), and finished projects under a "Done" fold.
- Empty state: "No projects yet. Start one for anything bigger than a single task."
- Phone: one column. Desktop: cards in a 3-column grid, same snapped heights as Today.

### Task 5: Today uses real projects
The Project progress card and its ring read from `toProjects`, not lists. "All projects" opens the Projects tab.

### Task 6: Tests, version, preview
UI tests for the Projects tab, the picker and the goal bars (fake HubDB gets the new tables and RPCs). Version bump, push, draft PR, Tim tests the preview.

## Review Focus
- A task on someone else's board: picker is read-only unless you can edit the task.
- Archived or deleted project: tasks drop the tag, nothing breaks.
- A project with 0 tasks and one with 200.
- Goal with current over target (shows full bar, real number).
- Month rollover: goals show for the current month only; last month's stay in the DB.

## Not in this step
Automatic goal counters (quotes closed, HOA renewals), projects spanning other managers' boards beyond tagging, Schedule tab (step 3).
