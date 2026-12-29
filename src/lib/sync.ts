/**
 * Lightweight background sync.
 *
 *  1. Every local write lands in IndexedDB first and its key goes into an outbox.
 *  2. When online + signed in, outbox rows are upserted to Supabase (parents first).
 *     Client-generated UUIDs make this idempotent → no duplicate sessions on retry.
 *  3. Then we pull rows changed on the server since our last cursor (server-side `synced_at`).
 *  4. Conflicts: newest `updated_at` wins, on both sides. A database trigger refuses
 *     to overwrite a newer server row with a stale one, and the client refuses to
 *     overwrite a newer local row with a stale server one.
 *  5. Failures leave the outbox intact; we just try again later.
 */
import type { Session } from '@supabase/supabase-js';
import { TABLES, type BaseRow, type TableName } from '../types/models';
import {
  applyRemote,
  applyRemoteProfile,
  getMeta,
  getOutbox,
  getState,
  markAllDirty,
  markClean,
  nowIso,
  onLocalChange,
  putMeta,
  resetLocal,
  rowForKey,
  setSyncState,
  update,
} from './db';
import { isNetworkError } from './online';
import { AUTH_KEY, getSupabase, syncConfigured } from './supabase';

let userId: string | null = null;
let running = false;
let rerun = false;
let timer: ReturnType<typeof setTimeout> | null = null;
let started = false;

function schedule(delay: number) {
  if (!userId) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), delay);
}

interface SavedLogin {
  id: string;
  email: string | null;
  /** null once it needs renewing */
  token: string | null;
}

function savedLogin(): SavedLogin | null {
  try {
    const s = JSON.parse(localStorage.getItem(AUTH_KEY) ?? 'null') as Session | null;
    if (!s?.user?.id) return null;
    return { id: s.user.id, email: s.user.email ?? null, token: (s.expires_at ?? 0) * 1000 > Date.now() + 30_000 ? s.access_token : null };
  } catch {
    return null;
  }
}

export async function startSync() {
  if (started) return;
  started = true;
  if (!syncConfigured) {
    setSyncState({ status: 'local', authChecked: true });
    return;
  }
  // Open at once with the login saved on this device. Checking it can need the network (it
  // expires every hour), and that can take half a minute on bad gym wifi.
  const saved = savedLogin();
  if (saved && saved.id === getMeta<string>('syncUser')) {
    setToken(saved.token);
    setSyncState({ email: saved.email, userId: saved.id, authChecked: true });
  }
  window.addEventListener('online', () => {
    setSyncState({ status: getState().sync.userId ? 'syncing' : 'local' });
    void syncNow();
  });
  window.addEventListener('offline', () => setSyncState({ status: 'offline' }));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') schedule(300);
  });
  onLocalChange(() => schedule(1500));
  setInterval(() => (userId ? schedule(0) : void syncNow()), 60_000);
  await connect();
}

let listening = false;
let connecting: Promise<void> | null = null;
/** Check the saved login with the server. Runs again until it worked. */
const connect = () =>
  (connecting ??= checkLogin().finally(() => {
    connecting = null;
  }));

async function checkLogin() {
  // Still nothing after a few seconds: say so, while it keeps trying
  const slow = setTimeout(() => getState().sync.userId && setSyncState({ status: 'offline' }), 5000);
  try {
    const sb = await getSupabase()!;
    if (!listening) {
      listening = true;
      sb.auth.onAuthStateChange((event, s) => {
        // Token refreshes keep the same user; only a real sign-out clears it.
        if (event === 'SIGNED_OUT' || (s && event !== 'INITIAL_SESSION')) void handleSession(s);
      });
    }
    const { session } = (await sb.auth.getSession()).data;
    // No session but the login is still saved = the server couldn't be reached. Stay signed in;
    // Supabase keeps retrying and reports back through onAuthStateChange.
    if (session || !savedLogin()) await handleSession(session);
    else setSyncState({ status: 'offline' });
  } catch (err) {
    console.warn('[liftlog] could not check the login', err);
    if (getState().sync.userId) setSyncState({ status: 'offline' });
  } finally {
    clearTimeout(slow);
    setSyncState({ authChecked: true });
  }
}

let accessToken: string | null = null;
/** The current token, if there is one. */
export const getAccessToken = () => accessToken;

let waitingForToken: ((token: string) => void) | null = null;

function setToken(token: string | null) {
  accessToken = token;
  if (!token || !waitingForToken) return;
  const run = waitingForToken;
  waitingForToken = null;
  run(token);
}

/**
 * Run with the access token: now, or once the login is renewed. Only the latest waiting call
 * is kept, so scheduling a rest alert replaces an older cancel and the other way round.
 */
export function withAccessToken(run: (token: string) => void) {
  waitingForToken = null;
  if (accessToken) run(accessToken);
  else waitingForToken = run;
}

let sessions: Promise<void> = Promise.resolve();
/** One at a time, so a quick sign-out and sign-in can't overlap. */
const handleSession = (session: Session | null) => (sessions = sessions.catch(() => {}).then(() => applySession(session)));

async function applySession(session: Session | null) {
  const id = session?.user.id ?? null;
  if (!id) waitingForToken = null;
  setToken(session?.access_token ?? null);
  if (id === userId && id === getState().sync.userId) return;
  const previous = getMeta<string>('syncUser');
  if (id && previous && previous !== id) {
    // A different account signed in on this device: start clean, before anything is shown.
    await resetLocal();
  }
  userId = id;
  setSyncState({ email: session?.user.email ?? null, userId: id });
  if (!id) {
    setSyncState({ status: 'local' });
    return;
  }
  if (previous !== id) {
    // First sync for this account on this device: upload anything logged before signing in.
    markAllDirty();
    putMeta('syncUser', id);
    putMeta('cursors', {});
    setSyncState({ status: 'syncing' });
  }
  schedule(0);
}

export function syncSoon() {
  schedule(0);
}

export async function syncNow() {
  if (!userId) {
    // Opened without a connection: the saved login still has to be renewed
    if (savedLogin()) await connect();
    return;
  }
  if (running) {
    rerun = true;
    return;
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    setSyncState({ status: 'offline' });
    return;
  }
  running = true;
  // While the server is out of reach, retry quietly so the notice doesn't blink
  if (getState().sync.status !== 'offline') setSyncState({ status: 'syncing', error: null });
  try {
    const held = await splitsCanGo();
    if (held) {
      // Splits were waiting for their column. Pull first: a newer version from another device
      // wins. Send what still waits as a new change, so devices that have the row take it too.
      await pull();
      for (const k of getOutbox()) if (k.startsWith('routines:')) update('routines', k.slice('routines:'.length), {});
    }
    await push();
    await pull();
    if (held) putMeta('rotationHeld', false);
    setSyncState({ status: 'idle', lastSyncedAt: nowIso(), error: null });
  } catch (err) {
    const message = err instanceof Error ? err.message : String((err as { message?: string } | null)?.message ?? err);
    console.warn('[liftlog] sync failed', err);
    // On wifi without internet the phone still says it is online; the failed request tells the truth
    setSyncState({ status: navigator.onLine && !isNetworkError(message) ? 'error' : 'offline', error: message });
  } finally {
    running = false;
    if (rerun) {
      rerun = false;
      schedule(500);
    }
  }
}

/** True when splits were held back for lack of the column and it exists by now. */
async function splitsCanGo(): Promise<boolean> {
  if (!getMeta<boolean>('rotationHeld')) return false;
  const { error } = await (await getSupabase()!).from('routines').select('rotation').limit(1);
  return !error;
}

async function push() {
  const sb = await getSupabase()!;
  const keys = getOutbox();
  if (keys.includes('profile')) {
    const p = getState().profile;
    const { error } = await sb.from('profiles').upsert({
      id: userId,
      weight_unit: p.weight_unit,
      default_rest_seconds: p.default_rest_seconds,
      active_routine_id: p.active_routine_id,
      updated_at: p.updated_at,
    });
    if (error) throw error;
    markClean([{ key: 'profile', updated_at: p.updated_at }]);
  }
  for (const table of TABLES) {
    const tableKeys = keys.filter((k) => k.startsWith(`${table}:`));
    for (let i = 0; i < tableKeys.length; i += 200) {
      const chunk = tableKeys.slice(i, i + 200);
      const rows = chunk.map((k) => [k, rowForKey(k)] as const).filter((x): x is [string, BaseRow] => !!x[1]);
      if (!rows.length) continue;
      const payload = rows.map(([, r]) => ({ ...r, user_id: userId }));
      const { error } = await sb.from(table).upsert(payload, { onConflict: 'id' });
      if (error && table === 'routines' && error.code === 'PGRST204') {
        // The database doesn't have routines.rotation yet. Sync the rest so workouts aren't
        // held up, and leave the routine queued: its split uploads once the column exists.
        const { error: retry } = await sb.from(table).upsert(
          payload.map((r) => {
            const { rotation: _pending, ...rest } = r as typeof r & { rotation?: unknown };
            return rest;
          }),
          { onConflict: 'id' },
        );
        if (retry) throw retry;
        putMeta('rotationHeld', true);
        continue;
      }
      if (error) throw error;
      markClean(rows.map(([key, r]) => ({ key, updated_at: r.updated_at })));
    }
  }
}

async function pull() {
  const sb = await getSupabase()!;
  const cursors = { ...(getMeta<Record<string, string>>('cursors') ?? {}) };
  for (const table of TABLES) {
    for (;;) {
      const since = cursors[table] ?? '1970-01-01T00:00:00Z';
      const { data, error } = await sb.from(table).select('*').gt('synced_at', since).order('synced_at').limit(1000);
      if (error) throw error;
      if (!data?.length) break;
      const rows = data.map(({ user_id: _u, synced_at: _s, ...rest }) => rest as BaseRow);
      applyRemote(table as TableName, rows);
      cursors[table] = data[data.length - 1].synced_at as string;
      if (data.length < 1000) break;
    }
  }
  putMeta('cursors', cursors);
  const { data: prof, error } = await sb.from('profiles').select('*').eq('id', userId).maybeSingle();
  if (error) throw error;
  if (prof) {
    applyRemoteProfile({
      weight_unit: prof.weight_unit,
      default_rest_seconds: prof.default_rest_seconds,
      active_routine_id: prof.active_routine_id,
      updated_at: prof.updated_at,
    });
  }
}

/* ---------------------------------- Auth ---------------------------------- */

export async function signIn(email: string, password: string) {
  const sb = await getSupabase();
  if (!sb) throw new Error('Sync is not configured');
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw error;
}

export async function signUp(email: string, password: string) {
  const sb = await getSupabase();
  if (!sb) throw new Error('Sync is not configured');
  const { data, error } = await sb.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: `${window.location.origin}${window.location.pathname}` },
  });
  if (error) throw error;
  return { needsConfirmation: !data.session };
}

export async function signOut() {
  // 'local' works without a connection too; the default keeps you signed in if the server is down
  try {
    await (await getSupabase())?.auth.signOut({ scope: 'local' });
  } catch {
    /* handled below */
  }
  try {
    localStorage.removeItem(AUTH_KEY);
  } catch {
    /* storage blocked */
  }
  await handleSession(null);
}
