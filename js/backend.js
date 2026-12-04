// Shared office on Supabase: GitHub sign-in, data sync and live presence.
// Does nothing unless js/config.js has a project URL and anon key (see SHARED).
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';
import { SHARED } from './config-state.js';
import { getState, applyRemote, setSyncHook } from './store.js';
import { setOAuthToken } from './github.js';

export const sb = SHARED
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
  })
  : null;

const KINDS = { tasks: 'task', issues: 'issue', prs: 'pr', approvals: 'approval' };
const COLL = { task: 'tasks', issue: 'issues', pr: 'prs', approval: 'approvals' };
const MOVE_EVERY_MS = 100;

let userId = '';
let login = '';
let dbChannel = null;
let presence = null;
let joined = false;
let pos = { x: 0, y: 0 };

const setAuth = (patch) => applyRemote((s) => ({ auth: { ...s.auth, ...patch } }));
const syncError = (msg) => applyRemote(() => ({ syncError: msg }));
const byNewest = (a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''));

const toMember = (r) => ({ id: r.id, login: r.login, name: r.name, dept: r.dept, role: r.role, doing: r.doing, status: r.status });
const toProfile = (r) => ({ name: r.name, dept: r.dept, role: r.role, doing: r.doing, status: r.status });

// ---------- Auth ----------

export function signIn() {
  return sb.auth.signInWithOAuth({
    provider: 'github',
    // `repo` lets the app raise PRs and issues with your GitHub sign-in (no token to paste).
    options: { scopes: 'read:user repo', redirectTo: location.origin + location.pathname },
  });
}

export async function signOut() {
  setOAuthToken('');
  await teardown();
  await sb.auth.signOut();
  location.reload();
}

export function startBackend(initialPos) {
  if (!SHARED) return;
  pos = { ...initialPos };
  setSyncHook(push);
  sb.auth.onAuthStateChange((_event, session) => {
    // GitHub's token only arrives right after the OAuth redirect; keep it for the GitHub API.
    if (session?.provider_token) setOAuthToken(session.provider_token);
    // Supabase advises not to call other client methods inside this callback.
    setTimeout(() => onSession(session), 0);
  });
}

async function onSession(session) {
  const id = session?.user?.id || '';
  if (id && id === userId) return; // token refresh, same person
  await teardown();
  userId = id;
  if (!session) return setAuth({ status: 'signedOut', userId: '', login: '' });
  if (new URLSearchParams(location.search).has('code')) history.replaceState(null, '', location.pathname);

  const meta = session.user.user_metadata || {};
  login = meta.user_name || meta.preferred_username || '';
  setAuth({ status: 'loading', userId: id, login });

  const { data: member, error } = await sb.rpc('is_member');
  if (error) return setAuth({ status: 'error', error: error.message });
  if (!member) return setAuth({ status: 'denied' });

  try {
    await loadAll();
  } catch (e) {
    return setAuth({ status: 'error', error: e.message });
  }
  subscribe();
  setAuth({ status: 'ready' });
}

// ---------- Load ----------

async function loadAll() {
  const [items, profiles, office] = await Promise.all([
    sb.from('items').select('id, kind, data'),
    sb.from('profiles').select('*'),
    sb.from('office').select('*').eq('id', 1).maybeSingle(),
  ]);
  const err = items.error || profiles.error || office.error;
  if (err) throw new Error(err.message);

  const coll = { tasks: [], issues: [], prs: [], approvals: [] };
  for (const r of items.data) coll[COLL[r.kind]]?.push({ ...r.data, id: r.id });
  Object.values(coll).forEach((list) => list.sort(byNewest));
  const mine = profiles.data.find((p) => p.id === userId);
  applyRemote(() => ({
    ...coll,
    members: profiles.data.map(toMember),
    profile: mine ? toProfile(mine) : null,
    topic: office.data?.topic || { text: '', meta: '' },
    settings: office.data?.settings || { repo: '' },
  }));
}

// ---------- Local changes → database ----------

async function push(prev, next) {
  if (next.auth.status !== 'ready') return;
  const now = new Date().toISOString();
  const writes = [];

  for (const [coll, kind] of Object.entries(KINDS)) {
    if (prev[coll] === next[coll]) continue;
    const before = new Map(prev[coll].map((x) => [x.id, x]));
    const after = new Map(next[coll].map((x) => [x.id, x]));
    const ups = [];
    for (const [id, x] of after) {
      const b = before.get(id);
      if (!b || JSON.stringify(b) !== JSON.stringify(x)) ups.push({ id, kind, data: x, updated_at: now });
    }
    const dels = [...before.keys()].filter((id) => !after.has(id));
    if (ups.length) writes.push(sb.from('items').upsert(ups));
    if (dels.length) writes.push(sb.from('items').delete().in('id', dels));
  }

  if (prev.topic !== next.topic || prev.settings !== next.settings) {
    writes.push(sb.from('office').update({ topic: next.topic, settings: next.settings, updated_at: now }).eq('id', 1));
  }

  if (prev.profile !== next.profile && next.profile) {
    const p = next.profile;
    writes.push(sb.from('profiles').upsert({
      id: userId, login, name: p.name, dept: p.dept, role: p.role, doing: p.doing || '', status: p.status || 'focus', updated_at: now,
    }));
    track();
  }

  const results = await Promise.all(writes);
  const failed = results.find((r) => r.error);
  if (failed) {
    console.warn('Sync failed', failed.error);
    syncError(`Couldn't save to the shared office: ${failed.error.message}`);
  }
}

// ---------- Database → local ----------

function upsertInto(list, rec) {
  const i = list.findIndex((x) => x.id === rec.id);
  if (i === -1) return [rec, ...list].sort(byNewest);
  const copy = list.slice();
  copy[i] = rec;
  return copy;
}

function subscribe() {
  dbChannel = sb.channel('office-db')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'items' }, (p) => {
      if (p.eventType === 'DELETE') {
        const id = p.old?.id;
        applyRemote((s) => Object.fromEntries(Object.keys(KINDS).map((c) => [c, s[c].filter((x) => x.id !== id)])));
        return;
      }
      const coll = COLL[p.new.kind];
      if (coll) applyRemote((s) => ({ [coll]: upsertInto(s[coll], { ...p.new.data, id: p.new.id }) }));
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'office' }, (p) => {
      if (p.new?.topic) applyRemote(() => ({ topic: p.new.topic, settings: p.new.settings }));
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, (p) => {
      if (!p.new?.id) return;
      applyRemote((s) => ({
        members: upsertInto(s.members, toMember(p.new)),
        ...(p.new.id === userId ? { profile: toProfile(p.new) } : {}),
      }));
    })
    .subscribe();

  presence = sb.channel('office-presence', { config: { presence: { key: userId } } });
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

async function teardown() {
  joined = false;
  if (dbChannel) await sb.removeChannel(dbChannel);
  if (presence) await sb.removeChannel(presence);
  dbChannel = presence = null;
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
