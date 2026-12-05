import { html, render, useState, useEffect, useRef, useCallback } from '../vendor/preact-htm.module.js';
import { useStore, update, isMe } from './store.js';
import { SEED_PEOPLE } from './seed.js';
import { SPAWN, DEPT_COLORS, DESKS, SPOTS, blocked, roomAt, route } from './world.js';
import { needsMe } from './loop.js';
import { SHARED } from './config-state.js';
import { IN_VSCODE, toHost } from './host.js';
import { startBackend, move, chooseOffice } from './backend.js';
import { human } from './sprites.js';
import { getToken, isRepo, listOpenPulls, toPr } from './github.js';
import { OfficeMap } from './components/OfficeMap.js';
import { SidePanel } from './components/SidePanel.js';
import { AuthModal, ProfileModal, SettingsModal, ReportIssueModal, AssignTaskModal } from './components/Modals.js';
import { OfficeGate, InviteModal } from './components/Offices.js';
import { RaisePrModal } from './components/RaisePr.js';

const SPEED = 3; // px per frame
const TALK_RANGE = 80;
const DIRS = {
  arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1],
  arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0],
};
const isTyping = (el) => el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

function usePrSync(state) {
  const connected = !!getToken() && isRepo(state.settings.repo);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const refresh = useCallback(async () => {
    if (!connected) return;
    setLoading(true); setError('');
    try {
      const fresh = (await listOpenPulls(state.settings.repo)).map(toPr);
      update((s) => ({
        prs: [
          ...fresh.map((f) => ({ ...f, linked: s.prs.find((p) => p.id === f.id)?.linked || '' })),
          ...s.prs.filter((p) => p.source !== 'github'),
        ],
      }));
    } catch (e) {
      setError(`GitHub: ${e.message}`);
    } finally { setLoading(false); }
  }, [connected, state.settings.repo]);
  useEffect(() => {
    refresh();
    if (!connected) return;
    const id = setInterval(refresh, 60000);
    return () => clearInterval(id);
  }, [refresh]);
  return { connected, loading, error, refresh };
}

const HAIRS = ['#1C1917', '#3F2A1D', '#7C2D12', '#A16207', '#422006', '#D6D3D1'];
const hairFor = (id = '') => HAIRS[[...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % HAIRS.length];

// Shared office: people online stand where they are; everyone else sits greyed out at a desk.
function sharedPeople(state) {
  const me = state.auth.userId;
  const online = new Map(state.online.map((o) => [o.id, o]));
  const others = state.members.filter((m) => m.id !== me && m.access === 'active').sort((a, b) => a.name.localeCompare(b.name));
  const look = (m) => ({ shirt: DEPT_COLORS[m.dept] || '#7C3AED', hair: hairFor(m.id) });
  let desk = 0;
  const list = others.map((m) => {
    const o = online.get(m.id);
    if (o) return { ...m, ...o, ...look(o), kind: 's', live: true };
    const d = DESKS[desk++ % DESKS.length];
    return { ...m, ...look(m), status: 'offline', kind: 'd', x: d.x + 30, y: d.y - 40 };
  });
  // Online but no saved profile yet (just signed up).
  for (const o of state.online) if (!others.some((m) => m.id === o.id) && o.id !== me) list.push({ ...o, ...look(o), kind: 's', live: true });
  return list;
}

function App() {
  const state = useStore();
  const asks = new Map((state.approvals || []).filter((a) => a.status === 'pending').map((a) => [a.agent, a.question]));
  const people = (SHARED ? sharedPeople(state) : SEED_PEOPLE).map((p) => (asks.has(p.id) ? { ...p, ask: asks.get(p.id) } : p));
  const needs = needsMe(state);
  useEffect(() => { if (IN_VSCODE) toHost({ type: 'needs', count: needs.count }); }, [needs.count]);
  const [selected, setSelected] = useState(SHARED ? { type: 'none', id: '' } : { type: 'person', id: 'priya' });
  const [tab, setTab] = useState('needs');
  const [modal, setModal] = useState(null);
  const [, setTick] = useState(0);

  const pos = useRef({ ...SPAWN });
  const frame = useRef(0);
  const keys = useRef(new Set());
  const path = useRef([]); // waypoints to walk through
  const mapRef = useRef();
  const wrapRef = useRef();
  const modalRef = useRef(null);
  const talkRef = useRef(() => {});
  const authReady = !SHARED || state.auth.status === 'ready';
  modalRef.current = modal || (!authReady ? 'auth' : !state.profile ? 'profile' : null);

  const nearest = () => {
    let best = null, bd = TALK_RANGE;
    for (const p of people) {
      const d = Math.hypot(p.x - pos.current.x, p.y - pos.current.y);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  };
  const onSelect = (type, id) => setSelected({ type, id });
  talkRef.current = () => { const n = nearest(); if (n) { onSelect('person', n.id); setTab('here'); } };

  useEffect(() => {
    const down = (e) => {
      if (modalRef.current || isTyping(e.target)) return;
      const k = e.key.toLowerCase();
      if (DIRS[k]) { e.preventDefault(); keys.current.add(k); path.current = []; }
      else if (k === 'e') talkRef.current();
    };
    const up = (e) => keys.current.delete(e.key.toLowerCase());
    const clear = () => keys.current.clear();
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', clear);

    let raf, walked = 0;
    const keepVisible = () => {
      const w = wrapRef.current; if (!w) return;
      const x = pos.current.x, m = 80;
      if (x - w.scrollLeft < m) w.scrollLeft = x - m;
      else if (x + 32 - w.scrollLeft > w.clientWidth - m) w.scrollLeft = x + 32 - w.clientWidth + m;
    };
    const tick = () => {
      let dx = 0, dy = 0;
      if (modalRef.current) keys.current.clear();
      keys.current.forEach((k) => { dx += DIRS[k][0]; dy += DIRS[k][1]; });
      if (dx || dy) {
        const n = Math.hypot(dx, dy); dx = (dx / n) * SPEED; dy = (dy / n) * SPEED;
      } else if (path.current.length) {
        const t = path.current[0];
        const ex = t.x - pos.current.x, ey = t.y - pos.current.y, dist = Math.hypot(ex, ey);
        if (dist < SPEED) path.current.shift();
        else { dx = (ex / dist) * SPEED; dy = (ey / dist) * SPEED; }
      }
      if (dx || dy) {
        const p = pos.current;
        let moved = false;
        if (dx && !blocked(p.x + dx, p.y)) { p.x += dx; moved = true; }
        if (dy && !blocked(p.x, p.y + dy)) { p.y += dy; moved = true; }
        if (!moved) path.current = [];
        else {
          walked += SPEED;
          if (walked >= 12) { walked = 0; frame.current ^= 1; }
          keepVisible();
          move(p.x, p.y);
          setTick((t) => t + 1);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', clear);
    };
  }, []);

  const onFloorClick = (e) => {
    const r = mapRef.current.getBoundingClientRect();
    path.current = [{ x: e.clientX - r.left - 16, y: e.clientY - r.top - 40 }];
  };
  const nudge = (dx, dy) => { path.current = [{ x: pos.current.x + dx, y: pos.current.y + dy }]; };
  const walkTo = (spot) => { const to = SPOTS[spot] || spot; if (to) path.current = route(pos.current, to); };
  const open = (kind, data = {}) => setModal({ kind, data });
  const close = () => setModal(null);
  const prSync = usePrSync(state);

  const profile = state.profile;
  const room = roomAt(pos.current.x, pos.current.y);
  const near = nearest();
  const me = {
    x: Math.round(pos.current.x), y: Math.round(pos.current.y), name: profile ? `${profile.name} (you)` : 'YOU',
    ask: needs.reviews.length ? `Review asked · ${needs.reviews[0].number ? `PR #${needs.reviews[0].number}` : needs.reviews[0].title.slice(0, 24)}` : '',
    sprite: human(DEPT_COLORS[profile?.dept] || '#7C3AED', SHARED ? hairFor(state.auth.userId) : '#422006', frame.current),
  };

  return html`
    <div class="app">
      <header class="hud">
        ${SHARED && state.office
          ? html`<button class="brand office-switch" title="Switch office" onClick=${() => chooseOffice()}>
              <div class="brand-mark" style=${{ background: state.office.color }}>${state.office.name.slice(0, 1).toUpperCase()}</div>${state.office.name} ▾</button>`
          : html`<div class="brand"><div class="brand-mark">O</div>Virtual Office</div>`}
        <div class="topic"><b>TOPIC OF THE DAY</b><span style=${{ fontSize: '16px' }}>${state.topic.text}</span><span class="meta">${state.topic.meta}</span></div>
        <button class=${`px-btn${needs.count ? ' yellow' : ''}`} onClick=${() => setTab('needs')}>Needs you · ${needs.count}</button>
        <button class="px-btn" onClick=${() => setTab('tasks')}>My tasks (${state.tasks.filter((t) => isMe(t.assignee) && t.status !== 'done').length})</button>
        <button class="px-btn" onClick=${() => open('pr')}>Raise PR</button>
        <button class="px-btn primary" onClick=${() => open('issue')}>+ Report issue</button>
        ${SHARED && state.office && html`<button class="px-btn" onClick=${() => open('people')}>${state.office.isAdmin ? '+ Invite' : 'People'}</button>`}
        <button class="px-btn" aria-label="Settings" onClick=${() => open('settings')}>⚙</button>
      </header>

      <div class="main">
        <div class="map-wrap" ref=${wrapRef}>
          <${OfficeMap} people=${people} me=${me} issues=${state.issues} prs=${state.prs}
            selected=${selected} onSelect=${(t, id) => { onSelect(t, id); setTab('here'); }} onFloorClick=${onFloorClick} mapRef=${mapRef} />
        </div>
        <${SidePanel} state=${state} people=${people} selected=${selected} tab=${tab} setTab=${setTab} onSelect=${onSelect}
          open=${open} nudge=${nudge} walkTo=${walkTo} talk=${() => talkRef.current()} prSync=${prSync}
          here=${{ room: room ? room.name : 'Hallway', note: room ? room.note : 'Walk through a doorway to enter a room', near }} />
      </div>

      ${!authReady && (['choose', 'pending'].includes(state.auth.status)
        ? html`<${OfficeGate} state=${state} onCreated=${() => open('people')} />`
        : html`<${AuthModal} auth=${state.auth} />`)}
      ${authReady && modal?.kind === 'people' && html`<${InviteModal} state=${state} onClose=${close} />`}
      ${authReady && !profile && html`<${ProfileModal} profile=${null} defaultName=${SHARED ? state.auth.login : ''} />`}
      ${state.syncError && html`<div class="err toast" role="alert" onClick=${() => update(() => ({ syncError: '' }))}>${state.syncError} (click to dismiss)</div>`}
      ${modal?.kind === 'profile' && html`<${ProfileModal} profile=${profile} onClose=${close} />`}
      ${modal?.kind === 'settings' && html`<${SettingsModal} state=${state} onClose=${() => { close(); prSync.refresh(); }} onEditProfile=${() => open('profile')} onPeople=${() => open('people')} />`}
      ${modal?.kind === 'issue' && html`<${ReportIssueModal} state=${state} people=${people}
        onClose=${(issue) => { close(); if (issue) { onSelect('issue', issue.id); setTab('here'); } }} />`}
      ${modal?.kind === 'task' && html`<${AssignTaskModal} people=${people} assignee=${modal.data.assignee} onClose=${close} />`}
      ${modal?.kind === 'pr' && html`<${RaisePrModal} state=${state} linkTo=${modal.data.linkTo}
        onClose=${(pr) => { close(); if (pr) { onSelect('pr', pr.id); setTab('here'); } }} />`}
    </div>`;
}

// In the desktop app (Tauri), links that would open a new tab go to the default browser instead.
if (window.__TAURI__?.opener) {
  document.addEventListener('click', (e) => {
    const a = e.target.closest?.('a[target="_blank"]');
    if (a && /^https?:\/\//.test(a.href)) {
      e.preventDefault();
      window.__TAURI__.opener.openUrl(a.href);
    }
  });
}

startBackend(SPAWN);
render(html`<${App} />`, document.getElementById('app'));
