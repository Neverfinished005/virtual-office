// Shared offices on Supabase: GitHub sign-in, create/join offices, data sync and live presence.
// Does nothing unless js/config.js has a project URL and anon key (see SHARED).
import { SUPABASE_URL, SUPABASE_ANON_KEY, PUBLIC_URL } from './config.js';
import { IN_VSCODE, hostSession, toHost } from './host.js';
import { SHARED } from './config-state.js';
import { getState, applyRemote, setSyncHook } from './store.js';
import { setOAuthToken } from './github.js';

export const sb = SHARED
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    // In VS Code the extension keeps the session, so the page doesn't store its own copy.
    auth: { persistSession: !IN_VSCODE, autoRefreshToken: true, detectSessionInUrl: !IN_VSCODE, flowType: 'pkce' },
  })
  : null;

const KINDS = { tasks: 'task', issues: 'issue', prs: 'pr', approvals: 'approval' };
const COLL = { task: 'tasks', issue: 'issues', pr: 'prs', approval: 'approvals' };
const MOVE_EVERY_MS = 100;
const LAST_OFFICE = 'virtual-office:last-office';
const JOIN_CODE = 'virtual-office:join-code';

let userId = '';
let login = '';
let officeId = '';
let dbChannel = null;
let presence = null;
let joined = false;
let pendingPoll = null;
let pos = { x: 0, y: 0 };

const setAuth = (patch) => applyRemote((s) => ({ auth: { ...s.auth, ...patch } }));
const syncError = (msg) => applyRemote(() => ({ syncError: msg }));
const byNewest = (a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
const fail = (r) => { if (r.error) throw new Error(r.error.message); return r.data; };

const toMember = (r) => ({
  id: r.user_id, login: r.login, name: r.name || r.login, dept: r.dept, role: r.role, doing: r.doing, status: r.status,
  isAdmin: r.is_admin, access: r.access,
});
const toProfile = (r) => (r.role ? { name: r.name, dept: r.dept, role: r.role, doing: r.doing, status: r.status } : null);
const toOffice = (o, me) => ({
  id: o.id, name: o.name, color: o.color, inviteCode: o.invite_code, requireApproval: o.require_approval, isAdmin: !!me?.is_admin,
});

// An invite link looks like …/virtual-office/#join=K7Q2XM4P. Keep the code through the GitHub sign-in redirect.
function readJoinLink() {
  const m = location.hash.match(/join=([A-Za-z0-9-]+)/);
  if (!m) return;
  localStorage.setItem(JOIN_CODE, m[1]);
  history.replaceState(null, '', location.pathname + location.search);
}

export const inviteLink = (code) => `${IN_VSCODE ? PUBLIC_URL : location.origin + location.pathname}#join=${code}`;

// ---------- Auth ----------

export function signIn() {
  // In VS Code the extension opens GitHub in the browser and gives the session back to this page.
  if (IN_VSCODE) return toHost({ type: 'signIn' });
  return sb.auth.signInWithOAuth({
    provider: 'github',
    // `repo` lets the app raise PRs and issues with your GitHub sign-in (no token to paste).
    options: { scopes: 'read:user repo', redirectTo: location.origin + location.pathname },
  });
}

export async function signOut() {
  setOAuthToken('');
  localStorage.removeItem(LAST_OFFICE);
  await closeOffice();
  if (IN_VSCODE) {
    await sb.auth.signOut({ scope: 'local' });
    return toHost({ type: 'signOut' }); // the extension forgets the session and reloads this page
  }
  await sb.auth.signOut();
  location.reload();
}

export function startBackend(initialPos) {
  if (!SHARED) return;
  readJoinLink();
  pos = { ...initialPos };
  setSyncHook(push);
  sb.auth.onAuthStateChange((_event, session) => {
    // GitHub's token only arrives right after the OAuth redirect; keep it for the GitHub API.
    if (session?.provider_token) setOAuthToken(session.provider_token);
    // Refreshed tokens go back to VS Code so the next start is still signed in.
    if (IN_VSCODE && session) toHost({ type: 'session', session: { access_token: session.access_token, refresh_token: session.refresh_token } });
    // Supabase advises not to call other client methods inside this callback.
    setTimeout(() => onSession(session), 0);
  });
  const given = IN_VSCODE && hostSession();
  if (given) {
    if (given.provider_token) setOAuthToken(given.provider_token);
    sb.auth.setSession({ access_token: given.access_token, refresh_token: given.refresh_token }).then((r) => {
      if (r.error) setAuth({ status: 'signedOut', notice: 'Please sign in again.' });
    });
  }
}

async function onSession(session) {
  const id = session?.user?.id || '';
  if (id && id === userId) return; // token refresh, same person
  await closeOffice();
  userId = id;
  if (!session) return setAuth({ status: 'signedOut', userId: '', login: '' });
  if (new URLSearchParams(location.search).has('code')) history.replaceState(null, '', location.pathname);

  const meta = session.user.user_metadata || {};
  login = meta.user_name || meta.preferred_username || '';
  setAuth({ status: 'loading', userId: id, login, error: '' });

  try {
    const code = localStorage.getItem(JOIN_CODE);
    if (code) {
      localStorage.removeItem(JOIN_CODE);
      try { return await joinOffice(code); } catch (e) { setAuth({ notice: e.message }); }
    }
    const offices = await loadOffices();
    const last = localStorage.getItem(LAST_OFFICE);
    const pick = offices.find((o) => o.id === last) || (offices.length === 1 ? offices[0] : null);
    if (pick) return await openOffice(pick.id);
    setAuth({ status: 'choose' });
  } catch (e) {
    setAuth({ status: 'error', error: e.message });
  }
}

// ---------- Offices ----------

export async function loadOffices() {
  const rows = fail(await sb.from('office_members')
    .select('office_id, access, is_admin, offices(id, name, color)').eq('user_id', userId));
  const offices = rows.filter((r) => r.offices).map((r) => ({
    id: r.office_id, name: r.offices.name, color: r.offices.color, access: r.access, isAdmin: r.is_admin,
  })).sort((a, b) => a.name.localeCompare(b.name));
  applyRemote(() => ({ offices }));
  return offices;
}

export async function createOffice({ name, color, repo, dept, role }) {
  const id = fail(await sb.rpc('create_office', {
    p_name: name, p_color: color, p_repo: repo, p_dept: dept, p_role: role, p_display: login,
  }));
  await loadOffices();
  await openOffice(id);
  return id;
}

export async function joinOffice(codeOrLink) {
  const m = String(codeOrLink).match(/join=([A-Za-z0-9-]+)/);
  const res = fail(await sb.rpc('join_office', { p_code: m ? m[1] : codeOrLink }));
  await loadOffices();
  await openOffice(res.office_id);
  return res;
}

// Back to the "create or join" screen (switch office).
export async function chooseOffice() {
  await closeOffice();
  localStorage.removeItem(LAST_OFFICE);
  await loadOffices();
  setAuth({ status: 'choose' });
}

export async function openOffice(id) {
  await closeOffice();
  setAuth({ status: 'loading' });
  const [office, members, items] = await Promise.all([
    sb.from('offices').select('*').eq('id', id).maybeSingle(),
    sb.from('office_members').select('*').eq('office_id', id),
    sb.from('items').select('id, kind, data').eq('office_id', id),
  ]);
  if (!office.data) { localStorage.removeItem(LAST_OFFICE); return chooseOffice(); }
  fail(members); fail(items);

  const mine = members.data.find((m) => m.user_id === userId);
  localStorage.setItem(LAST_OFFICE, id);
  officeId = id;
  const officeInfo = toOffice(office.data, mine);
  if (!mine || mine.access !== 'active') {
    applyRemote(() => ({ office: officeInfo }));
    setAuth({ status: 'pending' });
    pendingPoll = setInterval(() => openOffice(id).catch(() => {}), 10000);
    return;
  }

  const coll = { tasks: [], issues: [], prs: [], approvals: [] };
  for (const r of items.data) coll[COLL[r.kind]]?.push({ ...r.data, id: r.id });
  Object.values(coll).forEach((list) => list.sort(byNewest));
  applyRemote(() => ({
    ...coll,
    office: officeInfo,
    members: members.data.map(toMember),
    profile: toProfile(mine),
    topic: office.data.topic || { text: '', meta: '' },
    settings: { repo: office.data.repo || '' },
    online: [],
  }));
  subscribe();
  setAuth({ status: 'ready', notice: '' });
}

async function closeOffice() {
  clearInterval(pendingPoll);
  pendingPoll = null;
  joined = false;
  if (dbChannel) await sb.removeChannel(dbChannel);
  if (presence) await sb.removeChannel(presence);
  dbChannel = presence = null;
  officeId = '';
}

// ---------- Admin ----------

export async function newInviteCode() {
  const code = fail(await sb.rpc('new_invite_code', { oid: officeId }));
  applyRemote((s) => ({ office: { ...s.office, inviteCode: code } }));
}

export async function setRequireApproval(on) {
  fail(await sb.from('offices').update({ require_approval: on }).eq('id', officeId));
  applyRemote((s) => ({ office: { ...s.office, requireApproval: on } }));
}

export async function letIn(uid) {
  fail(await sb.from('office_members').update({ access: 'active' }).eq('office_id', officeId).eq('user_id', uid));
}

export async function removeMember(uid) {
  fail(await sb.from('office_members').delete().eq('office_id', officeId).eq('user_id', uid));
  applyRemote((s) => ({ members: s.members.filter((m) => m.id !== uid) }));
}

// ---------- Local changes → database ----------

async function push(prev, next) {
  if (next.auth.status !== 'ready' || !officeId) return;
  const now = new Date().toISOString();
  const writes = [];

  for (const [coll, kind] of Object.entries(KINDS)) {
    if (prev[coll] === next[coll]) continue;
    const before = new Map(prev[coll].map((x) => [x.id, x]));
    const after = new Map(next[coll].map((x) => [x.id, x]));
    const ups = [];
    for (const [id, x] of after) {
      const b = before.get(id);
      if (!b || JSON.stringify(b) !== JSON.stringify(x)) ups.push({ id, kind, data: x, office_id: officeId, updated_at: now });
    }
    const dels = [...before.keys()].filter((id) => !after.has(id));
    if (ups.length) writes.push(sb.from('items').upsert(ups));
    if (dels.length) writes.push(sb.from('items').delete().eq('office_id', officeId).in('id', dels));
  }

  if (prev.topic !== next.topic || prev.settings !== next.settings) {
    writes.push(sb.from('offices').update({ topic: next.topic, repo: next.settings.repo || '' }).eq('id', officeId));
  }

  if (prev.profile !== next.profile && next.profile) {
    const p = next.profile;
    writes.push(sb.from('office_members').update({
      name: p.name, dept: p.dept, role: p.role, doing: p.doing || '', status: p.status || 'focus',
    }).eq('office_id', officeId).eq('user_id', userId));
    track();
  }

  const results = await Promise.all(writes);
  const failed = results.find((r) => r.error);
  if (failed) {
    console.warn('Sync failed', failed.error);
    syncError(`Couldn't save to the office: ${failed.error.message}`);
  }
}

// ---------- Database → local ----------

function upsertInto(list, rec, key = 'id') {
  const i = list.findIndex((x) => x[key] === rec[key]);
  if (i === -1) return [rec, ...list].sort(byNewest);
  const copy = list.slice();
  copy[i] = rec;
  return copy;
}

function subscribe() {
  const id = officeId;
  dbChannel = sb.channel(`office-db:${id}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'items', filter: `office_id=eq.${id}` }, (p) => {
      if (p.eventType === 'DELETE') return; // deletes are not filtered by office; handled below
      const coll = COLL[p.new.kind];
      if (coll) applyRemote((s) => ({ [coll]: upsertInto(s[coll], { ...p.new.data, id: p.new.id }) }));
    })
    .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'items' }, (p) => {
      const gone = p.old?.id;
      if (gone) applyRemote((s) => Object.fromEntries(Object.keys(KINDS).map((c) => [c, s[c].filter((x) => x.id !== gone)])));
    })
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'offices', filter: `id=eq.${id}` }, (p) => {
      applyRemote((s) => ({
        topic: p.new.topic, settings: { repo: p.new.repo || '' },
        office: { ...s.office, name: p.new.name, color: p.new.color, inviteCode: p.new.invite_code, requireApproval: p.new.require_approval },
      }));
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'office_members', filter: `office_id=eq.${id}` }, (p) => {
      if (p.eventType === 'DELETE') return;
      const m = toMember(p.new);
      applyRemote((s) => ({
        members: upsertInto(s.members, m),
        ...(m.id === userId ? { profile: toProfile(p.new), office: { ...s.office, isAdmin: m.isAdmin } } : {}),
      }));
    })
    .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'office_members' }, (p) => {
      if (p.old?.office_id && p.old.office_id !== id) return;
      if (p.old?.user_id === userId) { chooseOffice(); return; } // removed from this office
      applyRemote((s) => ({ members: s.members.filter((x) => x.id !== p.old?.user_id) }));
    })
    .subscribe();

  presence = sb.channel(`office-presence:${id}`, { config: { presence: { key: userId } } });
  presence
    .on('presence', { event: 'sync' }, () => {
      const st = presence.presenceState();
      const online = Object.entries(st)
        .filter(([k]) => k !== userId)
        .map(([k, metas]) => ({ ...metas[metas.length - 1], id: k }));
      applyRemote(() => ({ online }));
    })
    .on('broadcast', { event: 'move' }, ({ payload }) => {
      applyRemote((s) => ({ online: s.online.map((o) => (o.id === payload.id ? { ...o, x: payload.x, y: payload.y } : o)) }));
    })
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') { joined = true; track(); }
    });
}

// ---------- My avatar ----------

function track() {
  if (!joined) return;
  const p = getState().profile;
  presence.track({
    login, name: p?.name || login, role: p?.role || '', dept: p?.dept || '', doing: p?.doing || '', status: p?.status || 'focus',
    x: Math.round(pos.x), y: Math.round(pos.y),
  });
}

let lastSent = 0;
let moveTimer = null;
let idleTimer = null;

function sendMove() {
  moveTimer = null;
  lastSent = Date.now();
  presence?.send({ type: 'broadcast', event: 'move', payload: { id: userId, x: Math.round(pos.x), y: Math.round(pos.y) } });
}

// Called by the walk loop. Positions go out as broadcasts (cheap, ~10/s); once you stop, the
// presence record is refreshed so people who join later see you in the right spot.
export function move(x, y) {
  pos = { x, y };
  if (!joined) return;
  const wait = MOVE_EVERY_MS - (Date.now() - lastSent);
  if (wait <= 0) sendMove();
  else if (!moveTimer) moveTimer = setTimeout(sendMove, wait);
  clearTimeout(idleTimer);
  idleTimer = setTimeout(track, 800);
}
