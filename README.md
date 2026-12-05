# Virtual Office

A pixel-art 2D office for a team: everyone has a department and role, sits at a desk and shows
what they're working on. Walk around, flag issues with pasted screenshots, assign tasks and
raise GitHub pull requests from inside the office.

It's a static site with no build step, so it runs on GitHub Pages.

## Run locally

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

ES modules need a server; opening `index.html` as a file won't work.

## Deploy to GitHub Pages

1. Push this repo to GitHub.
2. Repo **Settings → Pages → Source: GitHub Actions**.
3. Every push to `main` runs `.github/workflows/pages.yml` and publishes to
   `https://<user>.github.io/<repo>/`.

## Desktop apps (macOS, Windows, Linux)

The same web app is wrapped with [Tauri 2](https://tauri.app) (`src-tauri/`), which uses each OS's
built-in web view, so installers stay small.

**Build on GitHub (all three platforms):** push a tag like `v0.1.0` (or run the
*Desktop apps* workflow from the Actions tab). `.github/workflows/desktop.yml` builds:

- macOS: `.dmg` for Apple Silicon and Intel
- Windows: `.msi` and `.exe` installer
- Linux: `.AppImage`, `.deb`, `.rpm`

and attaches them to a **draft** GitHub Release for you to review and publish.

**Build locally** (needs [Rust](https://rustup.rs) and [Node](https://nodejs.org)):

```bash
bash scripts/build-dist.sh
npx @tauri-apps/cli@2 icon app-icon.png   # once, generates src-tauri/icons
npx @tauri-apps/cli@2 build               # installer in src-tauri/target/release/bundle/
# or: npx @tauri-apps/cli@2 dev           # run the app in a window
```

The builds are not code-signed yet: macOS will ask you to right-click → Open the first time, and
Windows SmartScreen will show "More info → Run anyway". Signing needs an Apple Developer account
and a Windows code-signing certificate.

## VS Code extension

`vscode-extension/` opens the office in a VS Code tab (the web app is copied into it at build time).
Sign-in goes through GitHub in your browser and comes back to VS Code (`vscode://neverfinished005.virtual-office/auth`,
which must be in Supabase's redirect URLs). The status bar shows how many things need you.

Every push to `main` that touches the app or the extension runs `.github/workflows/vscode.yml`, which puts
`virtual-office.vsix` on the **VS Code extension** release. Install: Extensions → ⋯ → Install from VSIX…

## Features (current)

- Pixel office with rooms per department, a Main Hall, a Lounge and an Issues & PRs room.
- Your avatar walks with arrow keys / WASD, click-to-walk or the on-screen pad. Walls and desks block you.
- Walk into a room to see its status; walk up to someone and press **E** to open their card.
- Profiles: name, department (Engineering, Design, Marketing, Sales, Leadership) and role.
- Tasks: assign to anyone (including AI agents), move through To do → In progress → In review → Done.
- Issues: title, area tag (Frontend / Backend / UI-UX / Content / Sales blocker), severity, details,
  **pasted or dropped screenshot**, assignee. Optionally also opened as a GitHub issue.
- Pull requests: raise a PR from an existing branch, link it to an office issue or task, add reviewers,
  open as draft. Linked tasks move to *In review*; GitHub-linked issues get `Fixes #N`.
  Open PRs are synced from GitHub every minute and shown on the PR board.

## GitHub connection

Settings (⚙) takes a repository (`owner/name`) and a **fine-grained personal access token**
scoped to that repo with *Pull requests: read & write*, *Contents: read*, *Issues: read & write*.
The token stays in the browser (session storage, or local storage if you tick "remember") and is
sent only to `api.github.com`. Without a token everything works in demo mode.
In the shared office, "Sign in with GitHub" provides the token, so nobody has to paste one.

## Data

Two modes, picked by `js/config.js`:

- **Demo** (config empty): data lives in the browser's `localStorage`, each person has their own copy.
- **Shared offices** (Supabase URL + anon key set): sign in with GitHub, then create an office (you're its
  admin) or join one with an invite link/code. Each office has its own people, tasks, issues, PRs, topic
  and repo; only its members can see it. Admins can require approval for new people.
  Changes update live and online avatars move in real time. Setup: [docs/SUPABASE_SETUP.md](docs/SUPABASE_SETUP.md).

## Code map

| Path | What it is |
| --- | --- |
| `js/main.js` | App shell, movement loop, keyboard and click-to-walk |
| `js/world.js` | Room layout, desks, furniture, collision |
| `js/sprites.js` | Box-shadow pixel sprites |
| `js/seed.js` | Demo people, tasks, issues, PRs |
| `js/store.js` | App state (`getState/update/useStore`); localStorage in demo mode |
| `js/config.js` | Supabase URL + anon key (empty = demo mode) |
| `js/backend.js` | Supabase: GitHub sign-in, create/join/switch offices, sync, realtime, live avatars |
| `js/components/Offices.js` | Create or join screen, invite link/code, members and approvals |
| `js/loop.js` | The issue → agent → PR → review loop and the "Needs you" list |
| `js/host.js` | Bridge to the VS Code extension (sign-in, session, Needs-you count) |
| `vscode-extension/` | VS Code extension: webview tab, GitHub sign-in via `vscode://` callback, status bar |
| `js/github.js` | GitHub REST calls (PRs, branches, issues) |
| `supabase/schema.sql` | Offices, members, items, access rules (RLS), invite codes, realtime; re-runnable |
| `js/components/` | Map, side panel, modals, Raise PR |
| `vendor/preact-htm.module.js` | Preact + htm 3.1.1, vendored, no build needed |
| `vendor/supabase.js` | supabase-js 2.120.0 UMD build, vendored |
