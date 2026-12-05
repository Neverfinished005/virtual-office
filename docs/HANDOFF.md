# Handoff — where we are and what's next

_Last updated: 2026-12-04. Update this file at the end of every working session._

## What we're building

A **virtual office for a team**: a top-down **pixel-art 2D office** where every person has a
**department** (Engineering, Design, Marketing, Sales, Leadership) and a **role**, sits at a desk,
and shows what they're working on. Your own avatar **walks around** (arrow keys / WASD / click).

Core ideas from the owner:
- Daily **topic of the day**, tasks per person, who's working on what, what's done.
- **Report issues** with a **pasted screenshot** (e.g. "frontend button too long"), tag them
  Frontend / Backend / UI-UX etc. Anyone can flag any area (a frontend dev can flag a backend issue).
- Connects with **AI coding agents** (Claude Code, Codex) and **VS Code**: agents appear in the
  office as teammates, can take tasks/issues and report progress.
- **Raise pull requests** from the app, linked to issues/tasks.
- Hosted on **GitHub Pages (github.io)** and shipped as **desktop apps for macOS, Windows, Linux**.

Design mockups (approved direction: pixel art + walkable avatar):
https://claude.ai/artifact/DZoaWi1DKEG9B53LuTWpkS

## Decisions made (and why)

| Decision | Why |
| --- | --- |
| Static app, **no build step**: plain ES modules + **Preact + htm** (vendored in `vendor/`) | The owner's Mac had **no Node/npm/Rust/brew**; GitHub Pages serves static files only. Runs with `python3 -m http.server`. |
| Data in **localStorage** for now (`js/store.js`) | Get a working app first. Store API (`getState/update/useStore`) is meant to be swapped for a backend. |
| GitHub access via a **fine-grained PAT** pasted in Settings | Pages has no server for OAuth. Token kept in session/local storage, sent only to api.github.com. To be replaced by Supabase GitHub OAuth. |
| **Tauri 2** for desktop (`src-tauri/`) | ~10 MB installers vs ~150 MB Electron; reuses the web app as-is. |
| Desktop installers built in **GitHub Actions** (`.github/workflows/desktop.yml`) | No local Rust/Node. Produces draft release: macOS dmg (arm64 + x64), Windows msi/exe, Linux AppImage/deb/rpm. |
| Repo **public**: https://github.com/Neverfinished005/virtual-office | Owner chose public so github.io works on the free plan. |
| Pages enabled with `build_type=workflow` | Site URL: https://neverfinished005.github.io/virtual-office/ |
| Repo-local git identity: `Neverfinished005` + GitHub noreply email | Machine had no git identity; avoids exposing personal email. |

## Status

### Done and tested in Chrome (demo mode)
- Pixel office: rooms, walls with doorways, desks, furniture, plants, Issues & PRs room with two boards.
- Walking: keys (smooth, rAF loop), click-to-walk, on-screen D-pad; wall + desk collision; avatar stays in view.
- Room detection ("You are in Engineering"), proximity **Press E · Talk to X** opens person card.
- First-run profile (name, department, role).
- Report issue: title, area tag, severity, details, **paste/drop/upload screenshot** (downscaled JPEG), assignee.
- Issue card: screenshot, reassign, resolve/reopen, **Raise PR for this** (prefills title, branch, link).
- Raise PR (demo mode) → PR board + PR card; linked task moves to *In review*.
- Tabs: Here / Tasks / PRs / Issues; assign tasks to people or AI agents; status cycling.
- No console errors.

### Shipped (2026-12-04)
- `main` pushed. `pages.yml` deploy passed; live site loads with no console errors.
- `desktop.yml` passed on all 4 jobs first try. Draft release **v0.1.0** holds: macOS dmg
  (arm64 + x64), Windows msi + setup.exe, Linux AppImage/deb/rpm. Windows/Linux installers not yet opened on a real machine;
  arm64 dmg tested on the owner's Mac (launches, office renders); release published as Latest.

### Shared office (Supabase) — live on GitHub Pages and localhost, tested 2026-12-04
- `js/backend.js`, `js/config.js`, `supabase/schema.sql`, setup guide `docs/SUPABASE_SETUP.md`.
- Off until `js/config.js` has a URL + anon key; demo mode unchanged (re-tested, no console errors).
- Sign in with GitHub (scope `read:user repo`; the provider token is reused for the GitHub API, so the
  PAT field is now optional). Access = GitHub logins in `allowed_logins` (checked via `auth.identities`,
  not editable user_metadata).
- Data: tasks/issues/PRs in one `items` table (jsonb), `office` row (topic, repo), `profiles`.
  Local `update()` is diffed and upserted; realtime postgres_changes merged back via `applyRemote`.
- Presence: who's online via presence; positions via broadcast ~10/s; offline members sit greyed at desks.
- Tested in Chrome with a dummy config + faked state (sign-in screen, live/offline avatars, sync error toast).
  Real project: `hfdminbspsslwljdwpvb` (Tokyo, org "thebatman", free plan). GitHub OAuth app "Virtual Office"
  (owner Neverfinished005, non-expiring user tokens since Supabase can't refresh GitHub provider tokens).
  Redirect URLs: Pages, localhost:8000, tauri://localhost, http://tauri.localhost. Members: `neverfinished005`.
  Tested in Chrome: sign-in → member check → profile saved → task/topic sync both ways between two tabs,
  delete sync, GitHub API works with the sign-in token. Not yet tested: two *different* users (presence/avatars).
- Known gaps: screenshots still stored inline (jsonb data URL), not a Storage bucket; desktop OAuth
  redirect (tauri://localhost) untested; AI agents not shown in shared mode yet (comes with the MCP server).

### Separate offices (2026-12-04) — pushed (bd9a649), live on Pages 2026-12-05
- Mockup approved: https://claude.ai/artifact/LWueHBhhPbJ4pRcbt7CQp4
- After GitHub sign-in: create an office (admin) or join with invite link `…/#join=CODE` / 8-char code.
  Last office opens automatically; switch from the office name in the top bar. Admin: invite link + code,
  new code, "ask me before someone new gets in" (pending → Let in / Decline, also in Needs you), remove members.
- DB v2 (`supabase/schema.sql`, applied to the live project): `offices`, `office_members` (membership +
  per-office profile), `items.office_id`; RPCs `create_office`, `join_office`, `new_invite_code`; triggers stop
  non-admins changing admin rights/approval or office name/code. v1 data moved into "My office"; v1 tables dropped.
- Tested: create office → invite screen, invite link joins, wrong code message, data isolation between two
  offices, switching, deleted-office fallback, demo mode. Not tested: a second GitHub account (pending/approval,
  presence between two people).

### VS Code extension (2026-12-05) — pushed, NOT yet tried inside VS Code
- Owner picked "office in a VS Code tab" (over a sidebar list or a launcher).
- `vscode-extension/` (plain JS, no deps): webview tab showing the web app, copied into `media/app` by
  `.github/workflows/vscode.yml`, which packs `virtual-office.vsix` onto the `vscode-extension` release on every push.
- Sign-in: the extension does Supabase OAuth with PKCE itself and returns to `vscode://neverfinished005.virtual-office/auth`
  (added to Supabase redirect URLs). Session lives in VS Code secret storage and is put into the page as
  `window.__VO_HOST`; `js/host.js` is the page side (sign-in/out, refreshed tokens, Needs-you count → status bar).
  In VS Code the page doesn't persist the session itself. Invite links use `PUBLIC_URL` from `js/config.js`.
- Tested: website unchanged; a fake-host page in Chrome opened the office with the handed-in session and sent
  `needs`/`session` messages; invite link pointed to Pages. Not tested: the real VS Code webview (CSP, module
  loading), the vscode:// callback, Cursor (`cursor://` would need its own redirect URL).

### Written but NOT yet verified
- Real GitHub mode (Settings → repo + token): list branches, create PR, request reviewers, create
  GitHub issue, sync open PRs every 60s. Test against a throwaway repo first.
- Minor: Actions warn that Node 20 actions are deprecated (checkout@v4 etc.); bump when v5 versions exist.

## Next steps (in order)

**Priorities now follow `docs/PRODUCT-FOCUS.md`** (P0: the full loop on the map, real GitHub sync, MCP server).
Built from the approved mockup (https://claude.ai/artifact/82aavtKzALRdqBuk5Uc2FR): "Needs you" tab + header
button, issue stage track (Open → Agent → PR open → In review → Merged) with a timeline log, CI/review chips on PR
board notes and cards, review bubble over you, agent approvals (raised hand, Allow/Deny), "Walk there" routing
through doorways (`route()` in world.js). Approvals sync as `items.kind = 'approval'`. Logic in `js/loop.js`.


1. (Done: macOS arm64 dmg launched fine on owner's Mac; v0.1.0 published.)
2. Test offices with a 2nd GitHub account.
3. P0 next: real GitHub sync of PR status, reviews and CI checks into `ci`/`review` fields (UI already shows them);
   MCP server for agents (needs Node, which this Mac lacks: decide TS-via-npx vs Python).
- (Push, Pages check and desktop build are done; Supabase backend below is built and live.)
4. **Shared backend (Supabase)** so the whole team shares one office:
   - Auth: GitHub OAuth (gives `provider_token` for PR/issue API calls; retire the PAT field).
   - Postgres tables: profiles (dept, role), tasks, issues, prs, topic; row-level security per workspace.
   - Realtime: presence channel for live avatar positions/status; changes feed for tasks/issues.
   - Storage bucket for screenshots (instead of data URLs in localStorage).
   - Replace `js/store.js` with a Supabase-backed store with the same API.
5. **Agent connection**: an MCP server (TypeScript, stdio, run via `npx`) that Claude Code / Codex
   load, with tools like `get_my_tasks`, `update_task_status`, `report_issue`, `raise_pr`,
   `set_doing` (updates the agent's bubble in the office). Talks to Supabase.
6. **VS Code extension**: install the .vsix and test sign-in in VS Code (see section above). Later: report issue from
   a code selection, auto Focus status.
7. Chat in rooms, proximity voice/video, admin roles & permissions, AI daily summary, editable topic of the day.
8. Code signing (Apple Developer ID, Windows cert) so installers open without warnings.

## How the owner likes to work
- Short, casual messages; wants to **see the UI** before building and approve it.
- Prefers game-like, visual, "virtual office vibe" over standard dashboards.
- Explain choices briefly; recommend one option.
