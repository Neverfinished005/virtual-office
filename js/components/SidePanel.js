import { html } from '../../vendor/preact-htm.module.js';
import { update, myId, isMe } from '../store.js';
import { STATUS, ISSUE_TAGS, STAGES, issueStage } from '../seed.js';
import { needsMe, reviewerIsMe, logIssue, answerApproval } from '../loop.js';
import { letIn, removeMember } from '../backend.js';
import { CI_CHIP, REVIEW_CHIP } from './OfficeMap.js';
import { human, robot } from '../sprites.js';
import { timeAgo } from '../util.js';

const TASK_FLOW = { todo: 'progress', progress: 'review', review: 'done', done: 'todo' };
const TASK_LABEL = { todo: 'To do', progress: 'In progress', review: 'In review', done: 'Done' };
const TASK_COLOR = { todo: '#E7E5E4', progress: '#DDD6FE', review: '#FED7AA', done: '#BBF7D0' };

const nameOf = (people, id) => (isMe(id) ? 'Me' : people.find((p) => p.id === id)?.name || 'Unassigned');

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

const Chip = ({ c }) => c && html`<span class="chip" style=${{ background: c.bg, color: c.ink }}>${c.text}</span>`;

function ApprovalBox({ a, people }) {
  const agent = people.find((p) => p.id === a.agent);
  return html`
    <div class="need ask">
      <span class="kind">AGENT ASKING · ${(agent?.name || a.agent).toUpperCase()}</span>
      <span style=${{ fontSize: '15px' }}>${a.question}</span>
      <div class="row">
        <button class="px-btn" style=${{ background: '#15803D' }} onClick=${() => answerApproval(a.id, 'allowed')}>Allow</button>
        <button class="px-btn light" onClick=${() => answerApproval(a.id, 'denied')}>Deny</button>
      </div>
    </div>`;
}

function PersonCard({ p, state, people, open }) {
  const st = STATUS[p.status] || STATUS.away;
  const tasks = state.tasks.filter((t) => t.assignee === p.id);
  const prs = state.prs.filter((x) => [p.name, p.login].filter(Boolean).map((n) => n.toLowerCase()).includes((x.author || '').toLowerCase()));
  return html`
    <section class="px-card">
      <div class="row" style=${{ gap: '12px' }}><${Avatar} p=${p} />
        <div><h2 style=${{ fontSize: '20px' }}>${p.name}</h2><div class="muted">${p.role} · ${p.dept}</div></div></div>
      <div class="row" style=${{ fontSize: '14px' }}><span class="dot" style=${{ background: st.color }}></span>${st.label}</div>
      <div class="list-item" style=${{ cursor: 'default' }}><span class="label">WORKING ON NOW</span><span class="t">${p.doing}</span></div>
      ${(state.approvals || []).filter((a) => a.agent === p.id && a.status === 'pending').map((a) => html`<${ApprovalBox} a=${a} people=${people} />`)}
      <div class="label">TASKS (${tasks.length})</div>
      ${tasks.length ? tasks.map((t) => html`<${TaskRow} t=${t} people=${people} />`) : html`<div class="muted">No tasks assigned yet.</div>`}
      ${prs.length > 0 && html`<div class="label">PULL REQUESTS</div>${prs.map((x) => html`<div class="muted">▸ ${x.title}</div>`)}`}
      <div class="row">
        <button class="px-btn primary grow" onClick=${() => open('task', { assignee: p.id })}>Assign task</button>
        <button class="px-btn light grow" disabled title="Chat arrives with the realtime backend">Message (soon)</button>
      </div>
    </section>`;
}

function IssueCard({ i, state, people, open, onSelect }) {
  const t = ISSUE_TAGS[i.tag] || ISSUE_TAGS.frontend;
  const set = (patch) => update((s) => ({ issues: s.issues.map((x) => (x.id === i.id ? { ...x, ...patch } : x)) }));
  const stage = issueStage(i, state.prs, people);
  const at = STAGES.findIndex(([k]) => k === stage);
  const pr = state.prs.find((p) => p.linked === i.id);
  const assign = (id) => { set({ assignee: id }); logIssue(i.id, id ? `Assigned to ${nameOf(people, id)}` : 'Unassigned'); };
  const toggle = () => { set({ status: i.status === 'open' ? 'resolved' : 'open' }); logIssue(i.id, i.status === 'open' ? 'Marked resolved' : 'Reopened'); };
  return html`
    <section class="px-card">
      <div class="row"><span class="chip" style=${{ background: t.bg, color: t.ink }}>${t.label} · ${i.sev}</span>
        ${i.status !== 'open' && html`<span class="chip" style=${{ background: '#BBF7D0' }}>RESOLVED</span>`}</div>
      <h2 style=${{ fontSize: '20px' }}>${i.title}</h2>
      ${i.screenshot ? html`<img class="shot" src=${i.screenshot} alt=${`Screenshot for ${i.title}`} />` : html`<div class="shot-empty">No screenshot attached</div>`}
      <div class="stages" aria-label=${`Stage: ${STAGES[at][1]}`}>
        ${STAGES.map(([k, label], n) => html`<span class=${n < at || stage === 'merged' ? 'done' : n === at ? 'now' : ''}>${label}</span>`)}
      </div>
      ${pr && html`<button class="list-item" onClick=${() => onSelect('pr', pr.id)}>
        <span class="t">${pr.number ? `PR #${pr.number}` : 'PR'} · ${pr.title}</span>
        <span class="row" style=${{ gap: '4px' }}><${Chip} c=${CI_CHIP[pr.ci]} />${pr.review && html`<${Chip} c=${REVIEW_CHIP(pr, reviewerIsMe(pr, state))} />`}</span></button>`}
      ${i.log?.length > 0 && html`<ul class="log">${i.log.map((l) => html`<li>${timeAgo(l.at)} · ${l.text}</li>`)}</ul>`}
      ${i.desc && html`<div style=${{ fontSize: '15px' }}>${i.desc}</div>`}
      <div class="muted">Reported by ${i.reporter} (${i.reporterDept}) · ${timeAgo(i.createdAt)}</div>
      ${i.ghUrl && html`<a href=${i.ghUrl} target="_blank" rel="noopener" style=${{ color: '#4338CA' }}>GitHub issue #${i.ghNumber} ↗</a>`}
      <label class="field"><span>Assigned to</span><select value=${i.assignee} onChange=${(e) => assign(e.target.value)}>
        <option value="">Unassigned</option>${people.map((p) => html`<option value=${p.id}>${p.name} · ${p.role}</option>`)}</select></label>
      <div class="row">
        <button class="px-btn primary grow" onClick=${() => open('pr', { linkTo: i.id })}>Raise PR for this</button>
        <button class="px-btn light grow" onClick=${toggle}>${i.status === 'open' ? 'Mark resolved' : 'Reopen'}</button>
      </div>
    </section>`;
}

function PrCard({ pr, state, walkTo }) {
  const issue = state.issues.find((i) => i.id === pr.linked);
  const task = state.tasks.find((t) => t.id === pr.linked);
  return html`
    <section class="px-card">
      <div class="row" style=${{ flexWrap: 'wrap', gap: '4px' }}><span class="chip" style=${{ background: pr.state === 'draft' ? '#E7E5E4' : '#BBF7D0' }}>${pr.number ? `PR #${pr.number}` : 'DEMO PR'} · ${pr.state.toUpperCase()}</span>
        <${Chip} c=${CI_CHIP[pr.ci]} />${pr.review && html`<${Chip} c=${REVIEW_CHIP(pr, reviewerIsMe(pr, state))} />`}</div>
      <h2 style=${{ fontSize: '20px' }}>${pr.title}</h2>
      <div class="muted">${pr.head} → ${pr.base} · by ${pr.author} · ${timeAgo(pr.createdAt)}</div>
      ${pr.reviewers?.length > 0 && html`<div class="muted">Reviewers: ${pr.reviewers.join(', ')}</div>`}
      ${issue && html`<div class="muted">Linked issue: ${issue.title}</div>`}
      ${task && html`<div class="muted">Linked task: ${task.title}</div>`}
      ${pr.url && html`<a class="px-btn primary" href=${pr.url} target="_blank" rel="noopener">${reviewerIsMe(pr, state) ? 'Review on GitHub ↗' : 'Open on GitHub ↗'}</a>`}
    </section>`;
}

export function SidePanel(props) {
  const { state, people, here, selected, tab, setTab, onSelect, open, nudge, talk, prSync, walkTo } = props;
  const needs = needsMe(state);
  const pick = (type, id) => { onSelect(type, id); setTab('here'); };
  const myTasks = state.tasks.filter((t) => isMe(t.assignee));
  const openIssues = state.issues.filter((i) => i.status === 'open');
  const openPrs = state.prs.filter((p) => p.state === 'open' || p.state === 'draft');
  const selPerson = selected.type === 'person' && people.find((p) => p.id === selected.id);
  const selIssue = selected.type === 'issue' && state.issues.find((i) => i.id === selected.id);
  const selPr = selected.type === 'pr' && state.prs.find((p) => p.id === selected.id);

  return html`
    <aside class="side">
      <div class="tabs" role="tablist">
        ${[['needs', `Needs you ${needs.count || ''}`], ['here', 'Here'], ['tasks', `Tasks ${myTasks.filter((t) => t.status !== 'done').length || ''}`], ['prs', `PRs ${openPrs.length || ''}`], ['issues', `Issues ${openIssues.length || ''}`]]
          .map(([k, label]) => html`<button role="tab" aria-selected=${tab === k} class=${`tab${tab === k ? ' on' : ''}${k === 'needs' && needs.count ? ' need-tab' : ''}`} onClick=${() => setTab(k)}>${label}</button>`)}
      </div>

      ${tab === 'needs' && html`
        <section class="px-card">
          <div class="label">WAITING ON YOU</div>
          ${needs.count === 0 && html`<div class="muted">Nothing needs you right now.</div>`}
          ${needs.reviews.map((p) => html`
            <div class="need">
              <span class="kind">REVIEW · ${p.number ? `PR #${p.number}` : 'PR'}</span>
              <span style=${{ fontSize: '15px' }}>${p.title}</span>
              <span class="row" style=${{ gap: '4px', fontSize: '13px' }}>${p.author} <${Chip} c=${CI_CHIP[p.ci]} /></span>
              <div class="row">
                ${p.url ? html`<a class="px-btn primary" href=${p.url} target="_blank" rel="noopener">Review on GitHub ↗</a>`
                  : html`<button class="px-btn primary" onClick=${() => pick('pr', p.id)}>Open</button>`}
                <button class="px-btn light" onClick=${() => { walkTo('prBoard'); pick('pr', p.id); }}>Walk there</button>
              </div>
            </div>`)}
          ${needs.approvals.map((a) => html`<${ApprovalBox} a=${a} people=${people} />`)}
          ${needs.joins.map((m) => html`
            <div class="need ask">
              <span class="kind">WANTS TO JOIN</span>
              <span style=${{ fontSize: '15px' }}><b>${m.login || m.name}</b> asked to join this office</span>
              <div class="row">
                <button class="px-btn" style=${{ background: '#15803D' }} onClick=${() => letIn(m.id)}>Let in</button>
                <button class="px-btn light" onClick=${() => removeMember(m.id)}>Decline</button>
              </div>
            </div>`)}
          ${needs.issues.map((i) => html`
            <button class="need" style=${{ textAlign: 'left', cursor: 'pointer', font: 'inherit' }} onClick=${() => pick('issue', i.id)}>
              <span class="kind">ASSIGNED TO YOU · ISSUE</span>
              <span style=${{ fontSize: '15px' }}>${i.title}</span>
              <span class="muted" style=${{ color: '#57534e' }}>${(ISSUE_TAGS[i.tag] || ISSUE_TAGS.frontend).label} · ${i.sev} · by ${i.reporter}</span>
            </button>`)}
        </section>`}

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
        ${selIssue && html`<${IssueCard} i=${selIssue} state=${state} people=${people} open=${open} onSelect=${onSelect} />`}
        ${selPr && html`<${PrCard} pr=${selPr} state=${state} walkTo=${walkTo} />`}`}

      ${tab === 'tasks' && html`
        <section class="px-card">
          <div class="row"><h3 class="grow">My tasks</h3><button class="px-btn primary" onClick=${() => open('task', { assignee: myId() })}>+ Task</button></div>
          ${myTasks.length ? myTasks.map((t) => html`<${TaskRow} t=${t} people=${people} />`) : html`<div class="muted">Nothing assigned to you yet.</div>`}
          <div class="label">WHOLE TEAM</div>
          ${state.tasks.filter((t) => !isMe(t.assignee)).map((t) => html`<${TaskRow} t=${t} people=${people} />`)}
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
