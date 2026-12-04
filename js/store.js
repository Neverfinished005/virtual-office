// Tiny app store persisted to localStorage. Swap this module for a Supabase-backed one later;
// components only use getState / update / useStore.
import { useEffect, useState } from '../vendor/preact-htm.module.js';
import { seedState } from './seed.js';

const KEY = 'virtual-office:v1';
let state = load();
const listeners = new Set();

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
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch (e) {
    // Usually the storage quota (large screenshots). Keep running in memory.
    console.warn('Could not save state', e);
  }
}

export const getState = () => state;

export function update(fn) {
  state = { ...state, ...fn(state) };
  save();
  listeners.forEach((l) => l(state));
}

export function useStore() {
  const [, setTick] = useState(0);
  useEffect(() => {
    const l = () => setTick((t) => t + 1);
    listeners.add(l);
    return () => listeners.delete(l);
  }, []);
  return state;
}

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()));

export function resetDemo() {
  const keep = { profile: state.profile, settings: state.settings };
  state = { ...seedState(), ...keep };
  save();
  listeners.forEach((l) => l(state));
}
