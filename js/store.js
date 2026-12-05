// App store. Components only use getState / update / useStore.
// Demo mode: persisted to localStorage. Shared mode (Supabase configured): js/backend.js loads the
// office from the database, receives remote changes through applyRemote, and is told about every
// local change through the sync hook so it can write it back.
import { useEffect, useState } from '../vendor/preact-htm.module.js';
import { seedState } from './seed.js';
import { SHARED } from './config-state.js';

const KEY = 'virtual-office:v1';
let state = SHARED ? emptyShared() : load();
const listeners = new Set();
let syncHook = null;

function emptyShared() {
  return {
    version: 1, profile: null, settings: { repo: '' }, topic: { text: '', meta: '' },
    tasks: [], issues: [], prs: [], approvals: [], members: [], online: [], office: null, offices: [],
    auth: { status: 'loading', userId: '', login: '' },
  };
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...seedState(), ...JSON.parse(raw) };
  } catch (e) {
    console.warn('Could not read saved state, starting fresh', e);
  }
  return seedState();
}

function save() {
  if (SHARED) return; // the database is the source of truth
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch (e) {
    // Usually the storage quota (large screenshots). Keep running in memory.
    console.warn('Could not save state', e);
  }
}

const notify = () => listeners.forEach((l) => l(state));

export const getState = () => state;

export function update(fn) {
  const prev = state;
  state = { ...state, ...fn(state) };
  save();
  notify();
  syncHook?.(prev, state);
}

// Changes that came from the server: apply without echoing them back.
export function applyRemote(fn) {
  state = { ...state, ...fn(state) };
  notify();
}

export const setSyncHook = (fn) => { syncHook = fn; };

export function useStore() {
  const [, setTick] = useState(0);
  const seen = state;
  useEffect(() => {
    const l = () => setTick((t) => t + 1);
    listeners.add(l);
    if (state !== seen) l(); // changed between render and subscribe

    return () => listeners.delete(l);
  }, []);
  return state;
}

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()));

// Id used for "assigned to me": the signed-in user's id in shared mode, 'me' in demo mode.
export const myId = () => (SHARED ? state.auth.userId : 'me');
export const isMe = (id) => !!id && id === myId();

export function resetDemo() {
  if (SHARED) return;
  const keep = { profile: state.profile, settings: state.settings };
  state = { ...seedState(), ...keep };
  save();
  notify();
}
