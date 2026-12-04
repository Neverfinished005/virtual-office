# Product focus: what makes Virtual Office different

_Written 2026-12-04 from a web search of similar products. Read this with `docs/HANDOFF.md`._

## The one-line pitch
**One office where humans and AI coding agents work side by side.** You paste a screenshot of a
bug, it becomes an issue, an agent picks it up at its desk, opens a GitHub PR, and a human reviews
and merges it. You can see every step on the pixel map.

## What already exists (and what they lack)

| Group | Examples | What they lack |
|---|---|---|
| Pixel offices for humans | Gather ($12–15/user/mo), WorkAdventure (open source), SoWork, Roam | No AI teammates. GitHub support is shallow: Gather shows PR icons, Roam shows the PR next to your office |
| Pixel offices for AI agents | Pixel Agents (VS Code, very popular), pixel-office, Agent Virtual Office, Claude-Office, My Virtual Office, Agent Office | Only show what agents are doing. No humans, issues, tasks or PRs |
| Agents that open PRs in a pixel office | Cubicle (Eternal128), Cubicle (JustVugg) | **Closest to us.** No humans in the office, no screenshot issues, and Cubicle (JustVugg) only uses local branches |
| Commercial "AI employees" | Teamy | Closed product with fixed AI roles. No GitHub workflow |
| Screenshot bug reporting | Marker.io (from $39/mo), Jam | Bug reports only, no office and no agents |

**Nobody has the full loop with humans and agents in the same office.** That loop is our product.
New agent-office clones appear every few weeks, so we need to move fast.

## What NOT to spend time on
- Fancy ways of showing agents (animations, personalities, XP). Pixel Agents and its clones do this
  well and for free. Keep ours simple. For tracking agents, consider reading Claude Code transcript
  files the way Pixel Agents does instead of inventing our own method.
- Video calls or proximity voice. Gather and others already do this; it can come later.

## Features to build, in priority order
Everything should be reachable from the office map. The goal is that people find it all **in one place**.

### P0: make the full loop work end to end
1. **Screenshot to issue to agent to PR to review**, visible on the map:
   - The issue card shows its status as it moves: Open → Agent working → PR open → In review → Merged.
   - The agent avatar walks to its desk and shows what it's doing ("Fixing #12 button width").
   - When the PR is open, the issue links to it, and the reviewer gets a bubble or notification.
2. **Real GitHub sync**, tested against a throwaway repo: issues ↔ GitHub issues, PR status, review
   status, CI checks (pass/fail badge on the PR card), and merged state.
3. **Agent connection (MCP server)** from HANDOFF step 5: `get_my_tasks`, `update_task_status`,
   `report_issue`, `raise_pr`, `set_doing`. Without this the agents are only decoration.

### P1: one place for the team's day
4. **Inbox / "Needs you" panel**: PRs waiting for my review, issues assigned to me, agents blocked
   and waiting for my approval. This is the screen people open first.
5. **Agent approvals in the office**: when an agent needs permission or input, its avatar raises a
   hand. Click it to answer.
6. **Activity feed**: what got merged, opened or resolved today, by humans and agents.
7. **AI daily summary** and an editable **topic of the day** (stand-up replacement).
8. **Room chat**, with links to issues and PRs that turn into cards.

### P2: reach people where they work
9. **VS Code extension**: my tasks and issues, report an issue with a screenshot from the editor, set Focus status.
10. **Browser "report issue" button / extension**: take a screenshot of any page and file it into the office (beats Marker.io for small teams).
11. Notifications: desktop (Tauri), plus a Slack or Discord webhook.
12. Agent stats: issues fixed, PRs merged, average review time, for humans and agents alike.

## Rules for whoever builds this
- **Mock up the UI first and get the owner's approval** before building (pixel-art style, game-like, not a plain dashboard).
- Follow `CLAUDE.md`: no build step, Preact + htm, test in Chrome with no console errors.
- Keep replies to the owner short. Recommend one option, don't list many.
- Update `docs/HANDOFF.md` when done.
