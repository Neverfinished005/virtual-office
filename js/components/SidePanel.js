import { html } from '../../vendor/preact-htm.module.js';
import { update } from '../store.js';
import { STATUS, ISSUE_TAGS } from '../seed.js';
import { human, robot } from '../sprites.js';
import { timeAgo } from '../util.js';

const TASK_FLOW = { todo: 'progress', progress: 'review', review: 'done', done: 'todo' };
const TASK_LABEL = { todo: 'To do', progress: 'In progress', review: 'In review', done: 'Done' };
const TASK_COLOR = { todo: '#E7E5E4', progress: '#DDD6FE', review: '#FED7AA', done: '#BBF7D0' };

const nameOf = (people, id) => (id === 'me' ? 'Me' : people.find((p) => p.id === id)?.name || 'Unassigned');

function TaskRow({ t, people }) {
  const next = () => update((s) => ({ tasks: s.tasks.map((x) => (x.id === t.id ? { ...x, status: TASK_FLOW[x.status] } : x)) }));
  return html`
    <div class="list-item" style=${{ cursor: 'default' }}>
      <span class="t" style=${{ textDecoration: t.status === 'done' ? 'line-through' : 'none' }}>${t.title}</span>
      <div class="row"><span class="muted grow">${nameOf(people, t.assignee)}</span>
        <button class="chip" style=${{ background: TASK_COLOR[t.status], cursor: 'pointer', minHeight: '32px' }}
          onClick=${next} title="Move to next status">${TASK_LABEL[t.status]} ▸</button></div>
    </div>`;
}

function Avatar({ p }) {
  const look = p.kind === 'r' ? robot() : human(p.shirt, p.hair, 0);
  return html`<div style=${{ width: '48px', height: '56px', background: '#E7E5E4', border: '3px solid #1C1917', position: 'relative', flex: 'none' }}>
    <div class="sprite" style=${{ left: '5px', top: '1px', boxShadow: look }}></div></div>`;
}

function PersonCard({ p, state, people, open }) {
  const st = STATUS[p.status] || STATUS.away;
  const tasks = state.tasks.filter((t) => t.assignee === p.id);
  const prs = state.prs.filter((x) => (x.author || '').toLowerCase() === p.name.toLowerCase());
  return html`
    <section class="px-card">
      <div class="row" style=${{ gap: '12px' }}><${Avatar} p=${p} />
        <div><h2 style=${{ fontSize: '20px' }}>${p.name}</h2><div class="muted">${p.role} · ${p.dept}</div></div></div>
      <div class="row" style=${{ fontSize: '14px' }}><span class="dot" style=${{ background: st.color }}></span>${st.label}</div>
      <div class="list-item" style=${{ cursor: 'default' }}><span class="label">WORKING ON NOW</span><span class="t">${p.doing}</span></div>
      <div class="label">TASKS (${tasks.length})</div>
      ${tasks.length ? tasks.map((t) => html`<${TaskRow} t=${t} people=${people} />`) : html`<div class="muted">No tasks assigned yet.</div>`}
      ${prs.length > 0 && html`<div class="label">PULL REQUESTS</div>${prs.map((x) => html`<div class="muted">▸ ${x.title}</div>`)}`}
      <div class="row">
        <button class="px-btn primary grow" onClick=${() => open('task', { assignee: p.id })}>Assign task</button>
        <button class="px-btn light grow" disabled title="Chat arrives with the realtime backend">Message (soon)</button>
      </div>
    </section>`;
}

function IssueCard({ i, people, open }) {
  const t = ISSUE_TAGS[i.tag] || ISSUE_TAGS.frontend;
  const set = (patch) => update((s) => ({ issues: s.issues.map((x) => (x.id === i.id ? { ...x, ...patch } : x)) }));
  return html`
    <section class="px-card">
      <div class="row"><span class="chip" style=${{ background: t.bg, color: t.ink }}>${t.label} · ${i.sev}</span>
        ${i.status !== 'open' && html`<span class="chip" style=${{ background: '#BBF7D0' }}>RESOLVED</span>`}</div>
      <h2 style=${{ fontSize: '20px' }}>${i.title}</h2>
      ${i.screenshot ? html`<img class="shot" src=${i.screenshot} alt=${`Screenshot for ${i.title}`} />` : html`<div class="shot-empty">No screenshot attached</div>`}
      ${i.desc && html`<div style=${{ fontSize: '15px' }}>${i.desc}</div>`}
      <div class="muted">Reported by ${i.reporter} (${i.reporterDept}) · ${timeAgo(i.createdAt)}</div>
      ${i.ghUrl && html`<a href=${i.ghUrl} target="_blank" rel="noopener" style=${{ color: '#4338CA' }}>GitHub issue #${i.ghNumber} ↗</a>`}
      <label class="field"><span>Assigned to</span><select value=${i.assignee} onChange=${(e) => set({ assignee: e.target.value })}>
        <option value="">Unassigned</option>${people.map((p) => html`<option value=${p.id}>${p.name} · ${p.role}</option>`)}</select></label>
      <div class="row">
        <button class="px-btn primary grow" onClick=${() => open('pr', { linkTo: i.id })}>Raise PR for this</button>
        <button class="px-btn light grow" onClick=${() => set({ status: i.status === 'open' ? 'resolved' : 'open' })}>${i.status === 'open' ? 'Mark resolved' : 'Reopen'}</button>
      </div>
    </section>`;
}

function PrCard({ pr, state }) {
  const issue = state.issues.find((i) => i.id === pr.linked);
  const task = state.tasks.find((t) => t.id === pr.linked);
  return html`
    <section class="px-card">
      <div class="row"><span class="chip" style=${{ background: pr.state === 'draft' ? '#E7E5E4' : '#BBF7D0' }}>${pr.number ? `PR #${pr.number}` : 'DEMO PR'} · ${pr.state.toUpperCase()}</span></div>
      <h2 style=${{ fontSize: '20px' }}>${pr.title}</h2>
      <div class="muted">${pr.head} → ${pr.base} · by ${pr.author} · ${timeAgo(pr.createdAt)}</div>
      ${pr.reviewers?.length > 0 && html`<div class="muted">Reviewers: ${pr.reviewers.join(', ')}</div>`}
      ${issue && html`<div class="muted">Linked issue: ${issue.title}</div>`}
      ${task && html`<div class="muted">Linked task: ${task.title}</div>`}
      ${pr.url && html`<a class="px-btn primary" href=${pr.url} target="_blank" rel="noopener">Open on GitHub ↗</a>`}
    </section>`;
}

export function SidePanel(props) {
  const { state, people, here, selected, tab, setTab, onSelect, open, nudge, talk, prSync } = props;
  const myTasks = state.tasks.filter((t) => t.assignee === 'me');
  const openIssues = state.issues.filter((i) => i.status === 'open');
  const openPrs = state.prs.filter((p) => p.state === 'open' || p.state === 'draft');
  const selPerson = selected.type === 'person' && people.find((p) => p.id === selected.id);
  const selIssue = selected.type === 'issue' && state.issues.find((i) => i.id === selected.id);
  const selPr = selected.type === 'pr' && state.prs.find((p) => p.id === selected.id);

  return html`
    <aside class="side">
      <div class="tabs" role="tablist">
        ${[['here', 'Here'], ['tasks', `Tasks ${myTasks.filter((t) => t.status !== 'done').length || ''}`], ['prs', `PRs ${openPrs.length || ''}`], ['issues', `Issues ${openIssues.length || ''}`]]
          .map(([k, label]) => html`<button role="tab" aria-selected=${tab === k} class=${`tab${tab === k ? ' on' : ''}`} onClick=${() => setTab(k)}>${label}</button>`)}
      </div>

      ${tab === 'here' && html`
        <section class="px-card dark">
          <div class="label">YOU ARE IN</div>
          <div style=${{ fontSize: '22px', fontWeight: 700 }}>${here.room}</div>
          <div style=${{ fontSize: '14px', color: '#E9D5FF' }}>${here.note}</div>
          ${here.near && html`<button class="px-btn yellow" onClick=${talk}>Press E · Talk to ${here.near.name}</button>`}
          <div class="row" style=${{ gap: '14px', alignItems: 'center' }}>
            <div class="dpad">
              <span></span><button class="px-btn" aria-label="Walk up" onClick=${() => nudge(0, -40)}>▲</button><span></span>
              <button class="px-btn" aria-label="Walk left" onClick=${() => nudge(-40, 0)}>◀</button>
              <button class="px-btn" aria-label="Walk down" onClick=${() => nudge(0, 40)}>▼</button>
              <button class="px-btn" aria-label="Walk right" onClick=${() => nudge(40, 0)}>▶</button>
            </div>
            <div style=${{ fontSize: '13px', color: '#E9D5FF', lineHeight: 1.4 }}>Arrow keys / WASD to walk. Click the floor to walk there. E to talk.</div>
          </div>
        </section>
        ${selPerson && html`<${PersonCard} p=${selPerson} state=${state} people=${people} open=${open} />`}
        ${selIssue && html`<${IssueCard} i=${selIssue} people=${people} open=${open} />`}
        ${selPr && html`<${PrCard} pr=${selPr} state=${state} />`}`}

      ${tab === 'tasks' && html`
        <section class="px-card">
          <div class="row"><h3 class="grow">My tasks</h3><button class="px-btn primary" onClick=${() => open('task', { assignee: 'me' })}>+ Task</button></div>
          ${myTasks.length ? myTasks.map((t) => html`<${TaskRow} t=${t} people=${people} />`) : html`<div class="muted">Nothing assigned to you yet.</div>`}
          <div class="label">WHOLE TEAM</div>
          ${state.tasks.filter((t) => t.assignee !== 'me').map((t) => html`<${TaskRow} t=${t} people=${people} />`)}
        </section>`}

      ${tab === 'prs' && html`
        <section class="px-card">
          <div class="row"><h3 class="grow">Pull requests</h3><button class="px-btn primary" onClick=${() => open('pr', {})}>+ Raise PR</button></div>
          <div class="row"><span class="muted grow">${prSync.connected ? `Synced with ${state.settings.repo}` : 'Demo mode · connect GitHub in Settings'}</span>
            ${prSync.connected && html`<button class="px-btn light" onClick=${prSync.refresh} disabled=${prSync.loading}>${prSync.loading ? '…' : 'Refresh'}</button>`}</div>
          ${prSync.error && html`<div class="err">${prSync.error}</div>`}
          ${state.prs.length === 0 && html`<div class="muted">No pull requests yet.</div>`}
          ${state.prs.map((p) => html`
            <button class="list-item" onClick=${() => { onSelect('pr', p.id); setTab('here'); }}>
              <span class="t">${p.number ? `#${p.number} ` : ''}${p.title}</span>
              <span class="muted">${p.head} → ${p.base} · ${p.author} · ${p.state}</span>
            </button>`)}
        </section>`}

      ${tab === 'issues' && html`
        <section class="px-card">
          <div class="row"><h3 class="grow">Flagged issues</h3><button class="px-btn primary" onClick=${() => open('issue', {})}>+ Report</button></div>
          ${state.issues.length === 0 && html`<div class="muted">No issues. Nice.</div>`}
          ${state.issues.map((i) => {
            const t = ISSUE_TAGS[i.tag] || ISSUE_TAGS.frontend;
            return html`
              <button class="list-item" onClick=${() => { onSelect('issue', i.id); setTab('here'); }} style=${{ opacity: i.status === 'open' ? 1 : 0.6 }}>
                <span class="row"><span class="chip" style=${{ background: t.bg, color: t.ink }}>${t.label}</span><span class="muted">${i.sev}${i.status !== 'open' ? ' · resolved' : ''}</span></span>
                <span class="t">${i.title}</span>
                <span class="muted">${i.reporter} (${i.reporterDept}) · ${timeAgo(i.createdAt)}${i.screenshot ? ' · screenshot' : ''}</span>
              </button>`;
          })}
        </section>`}
    </aside>`;
}
