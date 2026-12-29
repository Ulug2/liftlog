import { expect, it, vi } from 'vitest';
import type { WorkoutSession } from '../../types/models';

vi.stubGlobal('window', { addEventListener: () => {} });
vi.stubGlobal('document', { addEventListener: () => {} });
const db = await import('../db');
const actions = await import('../actions');
const { splitState } = await import('../queries');

let n = 0;
const train = (dayId: string) =>
  db.insert('workout_sessions', {
    routine_day_id: dayId,
    workout_name_snapshot: 'x',
    status: 'completed',
    started_at: new Date(Date.UTC(2026, 11, 1 + n++)).toISOString(),
  } as Omit<WorkoutSession, 'id' | 'created_at' | 'updated_at' | 'deleted_at'>);
const next = () => splitState(db.getState()).next!.index;

it('correcting or deleting the last workout after editing the split', async () => {
  await db.initDb();
  const [push, pull, legs] = ['Push', 'Pull', 'Legs'].map((x) => actions.createDay(x).id);
  train(push);
  const last = train(pull);
  expect(next()).toBe(2);
  actions.editSplit((s) => [...s, ...[push, pull].map((slot) => ({ slot, from: null }))]);
  expect(next()).toBe(2);
  // an hour later: still the same workout, not a second one
  db.update('workout_sessions', last.id, { started_at: new Date(Date.parse(last.started_at) + 3_600_000).toISOString() });
  expect(next()).toBe(2);
  db.update('workout_sessions', last.id, { deleted_at: new Date().toISOString() });
  expect(next()).toBe(1);
  db.update('workout_sessions', last.id, { deleted_at: null });
  expect(next()).toBe(2);
  train(legs);
  expect(next()).toBe(3);
});
