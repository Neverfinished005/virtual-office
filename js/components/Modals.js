import { html, useState, useEffect, useRef } from '../../vendor/preact-htm.module.js';
import { update, uid, resetDemo, myId } from '../store.js';
import { SHARED } from '../config-state.js';
import { signIn, signOut, chooseOffice } from '../backend.js';
import { DEPARTMENTS } from '../world.js';
import { ISSUE_TAGS } from '../seed.js';
import { readImage, imageFromClipboard } from '../util.js';
import { logLine } from '../loop.js';
import { getToken, getPat, getOAuthToken, setToken, isRepo, getViewer, getRepo, createIssue } from '../github.js';

export function Modal({ title, onClose, children, onPaste, wide }) {
  const ref = useRef();
  useEffect(() => {
    ref.current?.querySelector('input, select, textarea, button')?.focus();
    const onKey = (e) => { if (e.key === 'Escape' && onClose) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return html`
    <div class="overlay" onClick=${(e) => { if (e.target === e.currentTarget && onClose) onClose(); }} onPaste=${onPaste}>
      <div class=${`px-card modal${wide ? ' wide' : ''}`} role="dialog" aria-modal="true" aria-label=${title} ref=${ref}>
        <div class="row"><h2 class="grow" style=${{ fontSize: '22px' }}>${title}</h2>
          ${onClose && html`<button class="px-btn light" onClick=${onClose} aria-label="Close">✕</button>`}</div>
        ${children}
      </div>
    </div>`;
}

// Shown in shared mode until you're signed in and let in.
export function AuthModal({ auth }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const go = async () => {
    setBusy(true); setErr('');
    const { error } = await signIn();
    if (error) { setErr(error.message); setBusy(false); }
  };
  const body = {
    loading: html`<p class="muted" style=${{ margin: 0 }}>Opening the office…</p>`,
    signedOut: html`
      <p class="muted" style=${{ margin: 0 }}>Sign in with your GitHub account to join your team's office. The same sign-in lets you raise pull requests from here.</p>
      ${err && html`<div class="err">${err}</div>`}
      <button class="px-btn primary" onClick=${go} disabled=${busy}>${busy ? 'Opening GitHub…' : 'Sign in with GitHub'}</button>`,
    error: html`
      <div class="err">${auth.error || 'Something went wrong.'}</div>
      <div class="row"><button class="px-btn primary grow" onClick=${() => location.reload()}>Try again</button>
        <button class="px-btn light" onClick=${signOut}>Sign out</button></div>`,
  }[auth.status];
  return html`<${Modal} title="Virtual Office">${body}<//>`;
}

const STATUS_CHOICES = [['focus', 'Focus'], ['meeting', 'In a meeting'], ['away', 'Away']];

const ROLE_HINTS = {
  Engineering: ['Frontend Developer', 'Backend Developer', 'Full-stack Developer', 'QA Engineer', 'DevOps'],
  Design: ['UI/UX Designer', 'Product Designer', 'Graphic Designer'],
  Marketing: ['Content Writer', 'Growth Marketer', 'Social Media'],
  Sales: ['Account Executive', 'Sales Ops', 'Customer Success'],
  Leadership: ['Founder', 'Product Lead', 'Team Lead'],
};

export function ProfileModal({ profile, defaultName = '', onClose }) {
  const [name, setName] = useState(profile?.name || defaultName);
  const [dept, setDept] = useState(profile?.dept || 'Engineering');
  const [role, setRole] = useState(profile?.role || '');
  const [doing, setDoing] = useState(profile?.doing || '');
  const [status, setStatus] = useState(profile?.status || 'focus');
  const save = (e) => {
    e.preventDefault();
    if (!name.trim() || !role.trim()) return;
    update(() => ({ profile: { name: name.trim(), dept, role: role.trim(), doing: doing.trim(), status } }));
    onClose?.();
  };
  return html`
    <${Modal} title=${profile ? 'Your profile' : 'Welcome to the office'} onClose=${profile ? onClose : null}>
      ${!profile && html`<p class="muted" style=${{ margin: 0 }}>Tell the team who you are. You can change this later in Settings.</p>`}
      <form onSubmit=${save} style=${{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <label class="field"><span>Your name</span><input value=${name} onInput=${(e) => setName(e.target.value)} required /></label>
        <label class="field"><span>Department</span>
          <select value=${dept} onChange=${(e) => setDept(e.target.value)}>
            ${[...DEPARTMENTS, 'Leadership'].map((d) => html`<option value=${d}>${d}</option>`)}
          </select></label>
        <label class="field"><span>Role</span>
          <input list="role-hints" value=${role} onInput=${(e) => setRole(e.target.value)} placeholder="e.g. Frontend Developer" required />
          <datalist id="role-hints">${(ROLE_HINTS[dept] || []).map((r) => html`<option value=${r} />`)}</datalist></label>
        <label class="field"><span>Working on now</span>
          <input value=${doing} onInput=${(e) => setDoing(e.target.value)} placeholder="e.g. Checkout buttons" maxlength="40" /></label>
        <label class="field"><span>Status</span>
          <select value=${status} onChange=${(e) => setStatus(e.target.value)}>
            ${STATUS_CHOICES.map(([v, l]) => html`<option value=${v}>${l}</option>`)}
          </select></label>
        <button class="px-btn primary" type="submit">${profile ? 'Save' : 'Enter the office'}</button>
      </form>
    <//>`;
}

export function SettingsModal({ state, onClose, onEditProfile, onPeople }) {
  const [repo, setRepo] = useState(state.settings.repo || '');
  const [token, setTok] = useState(getPat());
  const usingSignIn = SHARED && !!getOAuthToken();
  const [remember, setRemember] = useState(!!localStorage.getItem('virtual-office:gh-token'));
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setMsg(null);
    if (repo && !isRepo(repo)) return setMsg({ err: 'Repository must look like owner/name.' });
    setToken(token, remember);
    update((s) => ({ settings: { ...s.settings, repo: repo.trim() } }));
    if (!getToken()) return setMsg({ ok: 'Saved. Without a token, PRs are demo-only.' });
    setBusy(true);
    try {
      const me = await getViewer();
      let text = `Connected as ${me.login}.`;
      if (repo) { const r = await getRepo(repo.trim()); text += ` Repo ${r.full_name} found (default branch: ${r.default_branch}).`; }
      setMsg({ ok: text });
    } catch (e) {
      setMsg({ err: e.message });
    } finally { setBusy(false); }
  };

  return html`
    <${Modal} title="Settings" onClose=${onClose}>
      <div class="label">YOU</div>
      <div class="row"><span class="grow">${state.profile?.name} · ${state.profile?.role} · ${state.profile?.dept}</span>
        <button class="px-btn light" onClick=${onEditProfile}>Edit profile</button></div>
      ${SHARED && html`<div class="row"><span class="muted grow">Signed in with GitHub as ${state.auth.login}</span>
        <button class="px-btn light" onClick=${signOut}>Sign out</button></div>
      <div class="label">OFFICE</div>
      <div class="row"><span class="grow">${state.office?.name}${state.office?.isAdmin ? ' · admin' : ''}</span>
        <button class="px-btn light" onClick=${onPeople}>${state.office?.isAdmin ? 'Invite & members' : 'Members'}</button>
        <button class="px-btn light" onClick=${() => { onClose(); chooseOffice(); }}>Switch office</button></div>`}
      <div class="label">GITHUB (FOR RAISING PULL REQUESTS)</div>
      <label class="field"><span>Repository (owner/name)${SHARED ? ' · shared with the whole office' : ''}</span><input value=${repo} onInput=${(e) => setRepo(e.target.value)} placeholder="your-org/your-app" /></label>
      ${usingSignIn && html`<p class="muted" style=${{ margin: 0 }}>PRs and issues use your GitHub sign-in. A token below is only needed to override it.</p>`}
      <label class="field"><span>Personal access token${usingSignIn ? ' (optional)' : ''}</span>
        <input type="password" value=${token} onInput=${(e) => setTok(e.target.value)} placeholder="github_pat_…" autocomplete="off" /></label>
      <p class="muted" style=${{ margin: 0 }}>Use a fine-grained token limited to this repo with <b>Pull requests: read and write</b>, <b>Contents: read</b> and <b>Issues: read and write</b>. It's stored only in this browser and sent only to api.github.com.</p>
      <label class="row" style=${{ fontSize: '14px' }}><input type="checkbox" checked=${remember} onChange=${(e) => setRemember(e.target.checked)} /> Remember on this device (otherwise cleared when the tab closes)</label>
      ${msg?.err && html`<div class="err">${msg.err}</div>`}
      ${msg?.ok && html`<div class="ok">${msg.ok}</div>`}
      <div class="row">
        <button class="px-btn primary grow" onClick=${save} disabled=${busy}>${busy ? 'Checking…' : 'Save & test connection'}</button>
        ${!SHARED && html`<button class="px-btn light" onClick=${() => { if (confirmReset()) { resetDemo(); onClose(); } }}>Reset demo data</button>`}
      </div>
    <//>`;
}

// Inline two-step confirm instead of window.confirm so the page never blocks.
let resetArmed = 0;
function confirmReset() {
  if (Date.now() - resetArmed < 4000) return true;
  resetArmed = Date.now();
  alertInline('Click "Reset demo data" again within 4 seconds to confirm.');
  return false;
}
function alertInline(text) {
  const el = document.createElement('div');
  el.className = 'err';
  el.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:20';
  el.textContent = text;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 4000);
}

export function ReportIssueModal({ state, people, onClose }) {
  const [title, setTitle] = useState('');
  const [tag, setTag] = useState('frontend');
  const [sev, setSev] = useState('Medium');
  const [desc, setDesc] = useState('');
  const [assignee, setAssignee] = useState('');
  const [shot, setShot] = useState('');
  const [toGithub, setToGithub] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const canGithub = !!getToken() && isRepo(state.settings.repo);

  const takeFile = async (file) => {
    try { setErr(''); setShot(await readImage(file)); } catch (e) { setErr(e.message); }
  };
  const onPaste = (e) => { const f = imageFromClipboard(e); if (f) { e.preventDefault(); takeFile(f); } };

  const submit = async (e) => {
    e.preventDefault();
    if (!title.trim()) return setErr('Give the issue a short title.');
    setBusy(true); setErr('');
    const issue = {
      id: uid(), title: title.trim(), tag, sev, desc: desc.trim(), screenshot: shot,
      reporter: state.profile.name, reporterDept: state.profile.dept, status: 'open', assignee, createdAt: new Date().toISOString(),
      log: [logLine(`${state.profile.name} reported it${shot ? ' with a screenshot' : ''}`), ...(assignee ? [logLine(`Assigned to ${people.find((p) => p.id === assignee)?.name || 'me'}`)] : [])],
    };
    try {
      if (toGithub && canGithub) {
        const body = `${issue.desc || '_No description_'}\n\n---\nReported in Virtual Office by ${issue.reporter} (${issue.reporterDept}) · ${ISSUE_TAGS[tag].label} · severity ${sev}${shot ? '\nA screenshot is attached in the office app.' : ''}`;
        const gi = await createIssue(state.settings.repo, { title: issue.title, body, labels: [tag] });
        issue.ghNumber = gi.number; issue.ghUrl = gi.html_url;
      }
      update((s) => ({ issues: [issue, ...s.issues] }));
      onClose(issue);
    } catch (e2) {
      setErr(`GitHub: ${e2.message}`);
      setBusy(false);
    }
  };

  return html`
    <${Modal} title="Report an issue" onClose=${() => onClose()} onPaste=${onPaste}>
      <form onSubmit=${submit} style=${{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <label class="field"><span>What's wrong?</span><input value=${title} onInput=${(e) => setTitle(e.target.value)} placeholder="e.g. Pay button is too long on mobile" /></label>
        <div class="grid2">
          <label class="field"><span>Area</span><select value=${tag} onChange=${(e) => setTag(e.target.value)}>
            ${Object.entries(ISSUE_TAGS).map(([k, t]) => html`<option value=${k}>${t.label}</option>`)}</select></label>
          <label class="field"><span>Severity</span><select value=${sev} onChange=${(e) => setSev(e.target.value)}>
            ${['Low', 'Medium', 'High', 'Critical'].map((v) => html`<option>${v}</option>`)}</select></label>
        </div>
        <label class="field"><span>Details</span><textarea value=${desc} onInput=${(e) => setDesc(e.target.value)} placeholder="Steps, what you expected, what happened"></textarea></label>
        <div class="field"><span>Screenshot (paste with Ctrl/⌘+V anywhere here, or choose a file)</span>
          ${shot ? html`<img class="shot" src=${shot} alt="Pasted screenshot preview" />`
            : html`<div class="shot-empty" onDragOver=${(e) => e.preventDefault()} onDrop=${(e) => { e.preventDefault(); takeFile(e.dataTransfer.files[0]); }}>Paste or drop a screenshot here</div>`}
          <div class="row"><input type="file" accept="image/*" aria-label="Choose screenshot file" onChange=${(e) => takeFile(e.target.files[0])} />
            ${shot && html`<button type="button" class="px-btn light" onClick=${() => setShot('')}>Remove</button>`}</div>
        </div>
        <label class="field"><span>Assign to (optional)</span><select value=${assignee} onChange=${(e) => setAssignee(e.target.value)}>
          <option value="">Unassigned — route to the ${ISSUE_TAGS[tag].label.toLowerCase()} team</option>
          ${people.map((p) => html`<option value=${p.id}>${p.name} · ${p.role}</option>`)}</select></label>
        <label class="row" style=${{ fontSize: '14px', opacity: canGithub ? 1 : 0.6 }}>
          <input type="checkbox" checked=${toGithub} disabled=${!canGithub} onChange=${(e) => setToGithub(e.target.checked)} />
          Also open it as a GitHub issue ${!canGithub && '(connect GitHub in Settings)'}</label>
        ${err && html`<div class="err">${err}</div>`}
        <button class="px-btn primary" type="submit" disabled=${busy}>${busy ? 'Sending…' : 'Flag issue'}</button>
      </form>
    <//>`;
}

export function AssignTaskModal({ people, assignee: initial, onClose }) {
  const [title, setTitle] = useState('');
  const [assignee, setAssignee] = useState(initial || myId());
  const submit = (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    update((s) => ({ tasks: [{ id: uid(), title: title.trim(), assignee, status: 'todo', createdBy: s.profile?.name, createdAt: new Date().toISOString() }, ...s.tasks] }));
    onClose();
  };
  return html`
    <${Modal} title="Assign a task" onClose=${onClose}>
      <form onSubmit=${submit} style=${{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <label class="field"><span>Task</span><input value=${title} onInput=${(e) => setTitle(e.target.value)} placeholder="e.g. Write tests for refund endpoint" /></label>
        <label class="field"><span>Assign to</span><select value=${assignee} onChange=${(e) => setAssignee(e.target.value)}>
          <option value=${myId()}>Me</option>
          ${people.map((p) => html`<option value=${p.id}>${p.name} · ${p.role}</option>`)}</select></label>
        <button class="px-btn primary" type="submit">Assign</button>
      </form>
    <//>`;
}
