// Offices: pick, create or join one after signing in; invite people and manage members.
import { html, useState } from '../../vendor/preact-htm.module.js';
import { DEPARTMENTS } from '../world.js';
import { Modal } from './Modals.js';
import {
  createOffice, joinOffice, openOffice, chooseOffice, signOut, inviteLink, newInviteCode, setRequireApproval, letIn, removeMember,
} from '../backend.js';

const COLORS = [['#2563EB', 'Blue'], ['#7C3AED', 'Purple'], ['#059669', 'Green'], ['#EA580C', 'Orange'], ['#DB2777', 'Pink']];
const fmtCode = (c = '') => (c.length === 8 ? `${c.slice(0, 4)}-${c.slice(4)}` : c);

function useBusy() {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const run = async (fn) => {
    setBusy(true); setErr('');
    try { await fn(); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return { busy, err, run };
}

function CreateForm({ onBack, onCreated }) {
  const [name, setName] = useState('');
  const [color, setColor] = useState(COLORS[0][0]);
  const [repo, setRepo] = useState('');
  const [dept, setDept] = useState('Engineering');
  const [role, setRole] = useState('');
  const { busy, err, run } = useBusy();
  const submit = (e) => {
    e.preventDefault();
    if (!name.trim() || !role.trim()) return;
    run(async () => { await createOffice({ name: name.trim(), color, repo: repo.trim(), dept, role: role.trim() }); onCreated(); });
  };
  return html`
    <form onSubmit=${submit} style=${{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
      <div class="row"><button type="button" class="px-btn light" onClick=${onBack}>◀ Back</button></div>
      <label class="field"><span>Office name</span><input value=${name} onInput=${(e) => setName(e.target.value)} placeholder="e.g. Acme Studio" maxlength="60" required /></label>
      <div class="field"><span>Office colour</span>
        <div class="row">${COLORS.map(([c, label]) => html`
          <button type="button" class=${`swatch${c === color ? ' on' : ''}`} style=${{ background: c }} aria-label=${label} aria-pressed=${c === color} onClick=${() => setColor(c)}></button>`)}</div></div>
      <label class="field"><span>GitHub repo (optional, for PRs and issues)</span><input value=${repo} onInput=${(e) => setRepo(e.target.value)} placeholder="your-org/your-app" /></label>
      <div class="grid2">
        <label class="field"><span>Your department</span><select value=${dept} onChange=${(e) => setDept(e.target.value)}>
          ${[...DEPARTMENTS, 'Leadership'].map((d) => html`<option value=${d}>${d}</option>`)}</select></label>
        <label class="field"><span>Your role</span><input value=${role} onInput=${(e) => setRole(e.target.value)} placeholder="e.g. Founder" required /></label>
      </div>
      ${err && html`<div class="err">${err}</div>`}
      <button class="px-btn primary" type="submit" disabled=${busy}>${busy ? 'Creating…' : 'Create office'}</button>
    </form>`;
}

// Shown in shared mode until you're inside an office.
export function OfficeGate({ state, onCreated }) {
  const [view, setView] = useState('home');
  const [code, setCode] = useState('');
  const { busy, err, run } = useBusy();
  const { auth, offices = [], office } = state;

  if (auth.status === 'pending') {
    return html`<${Modal} title=${office?.name || 'Office'}>
      <p style=${{ margin: 0 }}>You asked to join <b>${office?.name}</b>. An admin needs to let you in.</p>
      <p class="muted" style=${{ margin: 0, color: '#57534e' }}>This page checks every few seconds and opens the office as soon as you're in.</p>
      <div class="row"><button class="px-btn primary grow" onClick=${() => run(() => openOffice(office.id))} disabled=${busy}>Check now</button>
        <button class="px-btn light" onClick=${() => run(chooseOffice)}>Back</button></div>
    <//>`;
  }

  if (view === 'create') return html`<${Modal} title="Create an office"><${CreateForm} onBack=${() => setView('home')} onCreated=${onCreated} /><//>`;

  const join = (e) => { e.preventDefault(); if (code.trim()) run(() => joinOffice(code.trim())); };
  return html`
    <${Modal} title=${`Hi ${auth.login || 'there'}`} wide>
      <div class="row" style=${{ fontSize: '14px' }}><span class="grow" style=${{ color: '#44403c' }}>Signed in with GitHub</span>
        <button class="px-btn light" onClick=${signOut}>Sign out</button></div>
      ${auth.notice && html`<div class="err">${auth.notice}</div>`}
      <div class="grid2 gate">
        <div class="gate-card" style=${{ background: '#ede9fe' }}>
          <h3>Create an office</h3>
          <p>Start a new office for your team. You'll be its admin and can invite people.</p>
          <button class="px-btn primary" onClick=${() => setView('create')}>+ Create office</button>
        </div>
        <form class="gate-card" style=${{ background: '#fef9c3' }} onSubmit=${join}>
          <h3>Join with an invite</h3>
          <label class="field"><span>Invite code or link</span>
            <input value=${code} onInput=${(e) => setCode(e.target.value)} placeholder="e.g. K7Q2-XM4P" style=${{ letterSpacing: '2px' }} /></label>
          <button class="px-btn" style=${{ background: '#1c1917', color: '#fde047' }} type="submit" disabled=${busy}>${busy ? 'Joining…' : 'Join office'}</button>
        </form>
      </div>
      ${err && html`<div class="err">${err}</div>`}
      ${offices.length > 0 && html`
        <div class="label" style=${{ color: '#5b21b6' }}>YOUR OFFICES</div>
        <div class="grid2">${offices.map((o) => html`
          <button class="list-item office-pick" onClick=${() => run(() => openOffice(o.id))} disabled=${busy}>
            <span class="row"><span class="dot" style=${{ background: o.color, width: '22px', height: '22px' }}></span>
              <span><span class="t">${o.name}</span><br /><span style=${{ fontSize: '12px', color: '#44403c' }}>${o.access === 'pending' ? 'Waiting for OK' : o.isAdmin ? 'Admin' : 'Member'}</span></span></span>
          </button>`)}</div>`}
    <//>`;
}

export function InviteModal({ state, onClose }) {
  const { office, members, auth } = state;
  const [copied, setCopied] = useState(false);
  const { busy, err, run } = useBusy();
  const link = inviteLink(office.inviteCode);
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* select instead */ }
  };
  const waiting = members.filter((m) => m.access === 'pending');
  const active = members.filter((m) => m.access === 'active');
  return html`
    <${Modal} title=${office.isAdmin ? `Invite people to ${office.name}` : `People in ${office.name}`} onClose=${onClose}>
      ${office.isAdmin && html`
        <p style=${{ margin: 0, fontSize: '14px' }}>They sign in with GitHub and land straight in this office.</p>
        <div class="field"><span>Invite link</span>
          <div class="row"><input class="grow" readonly value=${link} onFocus=${(e) => e.target.select()} aria-label="Invite link" />
            <button class="px-btn primary" onClick=${copy}>${copied ? 'Copied' : 'Copy link'}</button></div></div>
        <div class="row" style=${{ fontSize: '14px', flexWrap: 'wrap' }}>Or share the code <b class="code">${fmtCode(office.inviteCode)}</b>
          <button class="px-btn light" onClick=${() => run(newInviteCode)} disabled=${busy}>New code</button>
          <span style=${{ color: '#57534e', fontSize: '12px' }}>(the old one stops working)</span></div>
        <label class="row" style=${{ fontSize: '14px', minHeight: '44px' }}>
          <input type="checkbox" checked=${office.requireApproval} onChange=${(e) => run(() => setRequireApproval(e.target.checked))} />
          Ask me before someone new gets in</label>
        ${waiting.length > 0 && html`<div class="label" style=${{ color: '#5b21b6' }}>WAITING FOR YOUR OK (${waiting.length})</div>
          ${waiting.map((m) => html`<div class="need ask row"><span class="grow"><b>${m.login || m.name}</b> wants to join</span>
            <button class="px-btn" style=${{ background: '#15803D' }} onClick=${() => run(() => letIn(m.id))}>Let in</button>
            <button class="px-btn light" onClick=${() => run(() => removeMember(m.id))}>Decline</button></div>`)}`}`}
      <div class="label" style=${{ color: '#5b21b6' }}>MEMBERS (${active.length})</div>
      ${active.map((m) => html`<div class="row" style=${{ fontSize: '14px' }}>
        <span class="grow"><b>${m.name}</b>${m.role ? ` · ${m.role}` : ''}${m.login && m.login.toLowerCase() !== m.name.toLowerCase() ? html` <span style=${{ color: '#57534e' }}>@${m.login}</span>` : ''}</span>
        ${m.isAdmin ? html`<b style=${{ fontSize: '12px' }}>Admin</b>`
          : office.isAdmin && html`<button class="px-btn light" onClick=${() => run(() => removeMember(m.id))}>Remove</button>`}
        ${m.id === auth.userId && !m.isAdmin && html`<button class="px-btn light" onClick=${() => run(async () => { await removeMember(m.id); await chooseOffice(); onClose(); })}>Leave</button>`}
      </div>`)}
      ${err && html`<div class="err">${err}</div>`}
      <button class="px-btn" style=${{ background: '#1c1917', color: '#fde047' }} onClick=${onClose}>${office.isAdmin ? 'Enter the office' : 'Close'}</button>
    <//>`;
}
