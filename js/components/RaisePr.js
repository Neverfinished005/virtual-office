import { html, useState, useEffect } from '../../vendor/preact-htm.module.js';
import { update, uid } from '../store.js';
import { ISSUE_TAGS } from '../seed.js';
import { slug } from '../util.js';
import { getToken, isRepo, getRepo, listBranches, createPull, requestReviewers, toPr } from '../github.js';
import { Modal } from './Modals.js';
import { logLine } from '../loop.js';

// Raise a pull request from an existing branch, optionally linked to an office issue or task.
export function RaisePrModal({ state, linkTo, onClose }) {
  const repo = state.settings.repo;
  const live = !!getToken() && isRepo(repo);
  const linkedIssue = state.issues.find((i) => i.id === linkTo);

  const [branches, setBranches] = useState([]);
  const [base, setBase] = useState('main');
  const [head, setHead] = useState(linkedIssue ? `fix/${slug(linkedIssue.title)}` : '');
  const [title, setTitle] = useState(linkedIssue ? `Fix: ${linkedIssue.title}` : '');
  const [body, setBody] = useState('');
  const [linked, setLinked] = useState(linkTo || '');
  const [reviewers, setReviewers] = useState('');
  const [draft, setDraft] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState(null);

  useEffect(() => {
    if (!live) return;
    (async () => {
      try {
        const [r, b] = await Promise.all([getRepo(repo), listBranches(repo)]);
        setBase(r.default_branch);
        const names = b.map((x) => x.name);
        setBranches(names);
        if (!head || !names.includes(head)) setHead(names.find((n) => n !== r.default_branch) || '');
      } catch (e) { setErr(`Could not load branches: ${e.message}`); }
    })();
  }, []);

  const linkOptions = [
    ...state.issues.filter((i) => i.status === 'open').map((i) => ({ id: i.id, label: `Issue: ${i.title}` })),
    ...state.tasks.filter((t) => t.status !== 'done').map((t) => ({ id: t.id, label: `Task: ${t.title}` })),
  ];

  const buildBody = () => {
    const issue = state.issues.find((i) => i.id === linked);
    const task = state.tasks.find((t) => t.id === linked);
    const lines = [body.trim() || '_No description_', '', '---', `Raised from Virtual Office by ${state.profile.name} (${state.profile.role}).`];
    if (issue) {
      lines.push(`Office issue: **${issue.title}** · ${ISSUE_TAGS[issue.tag]?.label} · reported by ${issue.reporter} (${issue.reporterDept})`);
      if (issue.ghNumber) lines.push(`Fixes #${issue.ghNumber}`);
    }
    if (task) lines.push(`Office task: **${task.title}**`);
    return lines.join('\n');
  };

  const submit = async (e) => {
    e.preventDefault();
    setErr('');
    if (!title.trim() || !head.trim() || !base.trim()) return setErr('Title, branch to merge and target branch are required.');
    if (head === base) return setErr('The branch to merge must be different from the target branch.');
    setBusy(true);
    try {
      let pr;
      if (live) {
        const gp = await createPull(repo, { title: title.trim(), head: head.trim(), base: base.trim(), body: buildBody(), draft });
        const names = reviewers.split(',').map((s) => s.trim().replace(/^@/, '')).filter(Boolean);
        let reviewNote = '';
        if (names.length) {
          try { await requestReviewers(repo, gp.number, names); }
          catch (re) { reviewNote = ` The PR was opened but reviewers could not be added: ${re.message}`; }
        }
        pr = { ...toPr(gp), linked, reviewers: names, review: names.length ? 'requested' : '' };
        setDone({ pr, note: reviewNote });
      } else {
        pr = { id: uid(), number: 0, title: title.trim(), head: head.trim(), base: base.trim(), author: state.profile.name, url: '',
          state: draft ? 'draft' : 'open', linked, reviewers: reviewers.split(',').map((s) => s.trim()).filter(Boolean), review: reviewers.trim() ? 'requested' : '',
          createdAt: new Date().toISOString(), source: 'demo' };
        setDone({ pr, note: '' });
      }
      update((s) => ({
        prs: [pr, ...s.prs.filter((p) => p.id !== pr.id)],
        tasks: s.tasks.map((t) => (t.id === linked && t.status !== 'done' ? { ...t, status: 'review' } : t)),
        issues: s.issues.map((i) => (i.id === linked ? { ...i, log: [...(i.log || []), logLine(`${pr.number ? `PR #${pr.number}` : 'PR'} opened by ${s.profile?.name || 'someone'}`)] } : i)),
      }));
    } catch (e2) {
      setErr(e2.message);
    } finally { setBusy(false); }
  };

  if (done) {
    return html`
      <${Modal} title="Pull request raised" onClose=${() => onClose(done.pr)}>
        <div class="ok">${done.pr.number ? `PR #${done.pr.number} is open on GitHub.` : 'Demo PR added to the PR board. Connect GitHub in Settings to raise real PRs.'}${done.note}</div>
        <div class="list-item" style=${{ cursor: 'default' }}><span class="t">${done.pr.title}</span><span class="muted">${done.pr.head} → ${done.pr.base}</span></div>
        ${done.pr.url && html`<a class="px-btn primary" href=${done.pr.url} target="_blank" rel="noopener">Open on GitHub</a>`}
        <button class="px-btn light" onClick=${() => onClose(done.pr)}>Back to the office</button>
      <//>`;
  }

  return html`
    <${Modal} title="Raise a pull request" onClose=${() => onClose()}>
      ${live ? html`<div class="ok">Raising on <b>${repo}</b> as a real GitHub PR.</div>`
        : html`<div class="err">Demo mode: the PR stays in this office only. Add a repo and token in Settings to raise it on GitHub.</div>`}
      <form onSubmit=${submit} style=${{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <label class="field"><span>Title</span><input value=${title} onInput=${(e) => setTitle(e.target.value)} placeholder="e.g. Fix pay button overflow" /></label>
        <div class="grid2">
          <label class="field"><span>Branch to merge</span>
            ${branches.length
              ? html`<select value=${head} onChange=${(e) => setHead(e.target.value)}>${branches.filter((b) => b !== base).map((b) => html`<option>${b}</option>`)}</select>`
              : html`<input value=${head} onInput=${(e) => setHead(e.target.value)} placeholder="fix/my-branch" />`}</label>
          <label class="field"><span>Into</span>
            ${branches.length
              ? html`<select value=${base} onChange=${(e) => setBase(e.target.value)}>${branches.map((b) => html`<option>${b}</option>`)}</select>`
              : html`<input value=${base} onInput=${(e) => setBase(e.target.value)} />`}</label>
        </div>
        <label class="field"><span>Linked issue or task</span><select value=${linked} onChange=${(e) => setLinked(e.target.value)}>
          <option value="">None</option>${linkOptions.map((o) => html`<option value=${o.id}>${o.label}</option>`)}</select></label>
        <label class="field"><span>Description</span><textarea value=${body} onInput=${(e) => setBody(e.target.value)} placeholder="What changed and how to test it"></textarea></label>
        <label class="field"><span>Reviewers (GitHub usernames, comma separated)</span><input value=${reviewers} onInput=${(e) => setReviewers(e.target.value)} placeholder="octocat, teammate" /></label>
        <label class="row" style=${{ fontSize: '14px' }}><input type="checkbox" checked=${draft} onChange=${(e) => setDraft(e.target.checked)} /> Open as draft</label>
        ${err && html`<div class="err">${err}</div>`}
        <button class="px-btn primary" type="submit" disabled=${busy}>${busy ? 'Raising…' : 'Raise PR'}</button>
      </form>
    <//>`;
}
