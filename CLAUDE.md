# Virtual Office — instructions for Claude

**Read `docs/HANDOFF.md` first.** It has the product vision, decisions, current status and the
ordered next steps. Update it at the end of every session (status + next steps).

## Project rules
- Static site, **no build step**: plain ES modules + Preact/htm from `vendor/preact-htm.module.js`.
  Don't introduce a bundler or npm dependency for the web app without asking the owner.
- Run locally: `python3 -m http.server 8000` → http://localhost:8000 (file:// won't work).
- After UI changes, check it in the browser (Claude in Chrome) and look for console errors.
- Web files deployed by `scripts/build-dist.sh` → `dist/` (used by Pages and Tauri). New top-level
  web folders must be added to that script.
- Desktop app: Tauri 2 in `src-tauri/`, built only in GitHub Actions (`desktop.yml`); this Mac has no
  Rust/Node.
- GitHub tokens: never log, commit or echo them. API calls go only to api.github.com.
- Code map is in `README.md`.
- Repo: https://github.com/Neverfinished005/virtual-office (public). Commit/push only when the owner asks.
