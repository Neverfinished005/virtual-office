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

### Written but NOT yet verified
- Real GitHub mode (Settings → repo + token): list branches, create PR, request reviewers, create
  GitHub issue, sync open PRs every 60s. Test against a throwaway repo first.
- Tauri desktop build + `desktop.yml` workflow (never run). Expect possible first-run fixes
  (icon generation step, tauri-action CLI invocation, CSP).
- `pages.yml` deploy (never run).

### Blocker at handoff
**Nothing has been pushed yet.** The repo exists on GitHub but is empty. The previous session ran
inside another project whose settings deny `git push`, so the push has to happen from here.

## Next steps (in order)

1. **Push**: `git push -u origin main` (there are local commits waiting).
2. Check the **Pages** run (`gh run list`), open https://neverfinished005.github.io/virtual-office/
   and smoke-test it.
3. **Desktop build**: `gh workflow run desktop.yml`, watch with `gh run watch`, fix failures until all
   4 matrix jobs pass. Then the owner reviews and publishes the draft release.
4. **Shared backend (Supabase)** so the whole team shares one office:
   - Auth: GitHub OAuth (gives `provider_token` for PR/issue API calls; retire the PAT field).
   - Postgres tables: profiles (dept, role), tasks, issues, prs, topic; row-level security per workspace.
   - Realtime: presence channel for live avatar positions/status; changes feed for tasks/issues.
   - Storage bucket for screenshots (instead of data URLs in localStorage).
   - Replace `js/store.js` with a Supabase-backed store with the same API.
5. **Agent connection**: an MCP server (TypeScript, stdio, run via `npx`) that Claude Code / Codex
   load, with tools like `get_my_tasks`, `update_task_status`, `report_issue`, `raise_pr`,
   `set_doing` (updates the agent's bubble in the office). Talks to Supabase.
6. **VS Code extension**: my tasks/issues in the sidebar, report issue from the editor, auto Focus status.
7. Chat in rooms, proximity voice/video, admin roles & permissions, AI daily summary, editable topic of the day.
8. Code signing (Apple Developer ID, Windows cert) so installers open without warnings.

## How the owner likes to work
- Short, casual messages; wants to **see the UI** before building and approve it.
- Prefers game-like, visual, "virtual office vibe" over standard dashboards.
- Explain choices briefly; recommend one option.
