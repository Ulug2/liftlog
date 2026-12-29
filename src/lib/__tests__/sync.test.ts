import { beforeAll, expect, it, vi } from 'vitest';

/** A tiny fake of the Supabase tables, with or without the `rotation` column. */
type Row = Record<string, unknown> & { id: string; updated_at: string; synced_at: string };
const server = vi.hoisted(() => ({ hasColumn: false, tables: {} as Record<string, Row[]>, clock: Date.now() }));

vi.mock('../supabase', () => {
  const rows = (t: string) => (server.tables[t] ??= []);
  const missing = { error: { code: 'PGRST204', message: "Could not find the 'rotation' column" }, data: null };
  const from = (t: string) => ({
    upsert: async (p: Row | Row[]) => {
      const list = Array.isArray(p) ? p : [p];
      if (t === 'routines' && !server.hasColumn && list.some((r) => 'rotation' in r)) return missing;
      // like the real foreign key
      if (t === 'routine_days' && list.some((d) => !rows('routines').some((r) => r.id === d.routine_id))) return { error: { code: '23503', message: 'foreign key' } };
      for (const r of list) {
        const i = rows(t).findIndex((x) => x.id === r.id);
        const row = { ...r, synced_at: new Date(++server.clock).toISOString() };
        if (i < 0) rows(t).push(row);
        else if (r.updated_at >= rows(t)[i].updated_at) rows(t)[i] = { ...rows(t)[i], ...row };
      }
      return { error: null };
    },
    select: (cols: string) => {
      let since = '';
      const q = {
        gt: (_: string, s: string) => ((since = s), q),
        order: () => q,
        eq: () => q,
        limit: async () => (cols === 'rotation' && !server.hasColumn ? missing : { error: null, data: rows(t).filter((r) => r.synced_at > since).map((r) => ({ ...r })) }),
        maybeSingle: async () => ({ data: null, error: null }),
      };
      return q;
    },
  });
  const auth = { getSession: async () => ({ data: { session: { access_token: 'x', user: { id: 'me', email: 'e' } } } }), onAuthStateChange: () => {} };
  return { AUTH_KEY: 'k', syncConfigured: true, getSupabase: async () => ({ from, auth }) };
});

const listener = { addEventListener: () => {} };
vi.stubGlobal('window', listener);
vi.stubGlobal('document', listener);
vi.stubGlobal('localStorage', { getItem: () => null });
vi.stubGlobal('navigator', { onLine: true });

const db = await import('../db');
const sync = await import('../sync');
const actions = await import('../actions');
let id = '';
const local = () => db.getState().tables.routines[id];

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'setTimeout', 'Date'], now: Date.now() });
  await db.initDb();
  id = actions.createRoutine('Mine').id;
  actions.createDay('Push');
  actions.createDay('Pull');
  await sync.startSync();
  await sync.syncNow();
});

it('without the column everything else syncs and the split waits on the device', () => {
  expect(db.getState().sync.status).toBe('idle');
  expect(server.tables.routine_days).toHaveLength(2);
  expect(server.tables.routines[0]).not.toHaveProperty('rotation');
  expect(local().rotation!.slots).toHaveLength(2);
  expect(db.getOutbox()).toEqual([`routines:${id}`]);
});

it('a rename from another device does not wipe the waiting split', async () => {
  const later = new Date(Date.now() + 5000).toISOString();
  Object.assign(server.tables.routines[0], { name: 'Renamed', updated_at: later, synced_at: new Date((server.clock += 10)).toISOString() });
  await sync.syncNow();
  expect(local().name).toBe('Renamed');
  expect(local().rotation!.slots).toHaveLength(2);
  expect(db.getOutbox()).toContain(`routines:${id}`);
});

it('a newer split from another device wins over the waiting one', async () => {
  server.hasColumn = true;
  const mine = structuredClone(local().rotation!);
  const other = { ...mine, slots: ['rest'] };
  const row = server.tables.routines[0];
  const kept = { ...row };
  Object.assign(row, { rotation: other, updated_at: new Date(Date.now() + 8000).toISOString(), synced_at: new Date((server.clock += 10)).toISOString() });
  await sync.syncNow();
  expect(server.tables.routines[0].rotation).toEqual(other);
  expect(local().rotation).toEqual(other);
  // back to waiting without the column, for the next test
  server.hasColumn = false;
  server.tables.routines[0] = kept;
  vi.setSystemTime(Date.now() + 9000);
  actions.restoreRotation(id, mine);
  await sync.syncNow();
  expect(db.getOutbox()).toContain(`routines:${id}`);
});

it('once the column exists the split is sent as a newer change', async () => {
  // a routine made while waiting, which the server has never seen
  const fresh = actions.createRoutine('Second');
  actions.createDay('Full Body');
  server.hasColumn = true;
  const before = server.tables.routines[0].updated_at;
  Object.assign(server.tables.routines[0], { rotation: null });
  vi.setSystemTime(Date.now() + 10_000);
  await sync.syncNow();
  const row = server.tables.routines[0];
  expect((row.rotation as { slots: string[] }).slots).toHaveLength(2);
  expect(row.updated_at > before).toBe(true);
  expect(db.getState().sync.status).toBe('idle');
  expect(server.tables.routines.some((r) => r.id === fresh.id)).toBe(true);
  expect(db.getOutbox()).toEqual([]);
});
