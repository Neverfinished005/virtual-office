// Whether the shared (Supabase) office is switched on. Kept separate so store.js can import it
// without loading the backend.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

export const SHARED = !!(SUPABASE_URL && SUPABASE_ANON_KEY && window.supabase);
