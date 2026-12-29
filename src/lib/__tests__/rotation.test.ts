import { describe, expect, it } from 'vitest';
import { editRotation, effectiveRotation, matchTemplate, nextUp, replay, REST, restDue, shortName, SPLIT_TEMPLATES } from '../rotation';

const day = (id: string, ...w: number[]) => ({ id, scheduled_weekdays: w });
const R = REST;
const saved = (slots: string[]) => ({ slots, at: -1, done: [], since: null });
const next = (rot: string[], trained: (string | null)[]) => nextUp(rot, replay(rot, trained).position);

describe('effectiveRotation', () => {
  it('turns the old Mon–Sat schedule into PPLRULR', () => {
    expect(effectiveRotation(null, [day('P', 1), day('Pu', 2), day('L', 3), day('U', 5), day('L2', 6)])).toEqual(['P', 'Pu', 'L', R, 'U', 'L2', R]);
  });
  it('uses day order when the schedule is incomplete', () => {
    expect(effectiveRotation(null, [day('A', 1), day('B')])).toEqual(['A', 'B']);
  });
  it('drops days that no longer exist from a saved rotation', () => {
    expect(effectiveRotation(saved(['A', R, 'gone', 'B']), [day('A'), day('B')])).toEqual(['A', R, 'B']);
  });
  it('keeps an intentionally empty saved rotation empty', () => {
    expect(effectiveRotation(saved([]), [day('A')])).toEqual([]);
  });
});

describe('what comes next', () => {
  const rot = ['P', 'Pu', 'L', R, 'U', 'L2', R];
  it('starts at the first training day', () => {
    expect(next(rot, [])).toEqual({ index: 0, dayId: 'P', restsBefore: 0 });
    expect(next([R, 'P'], [])).toEqual({ index: 1, dayId: 'P', restsBefore: 0 });
  });
  it('walks the split, jumps rest days and wraps', () => {
    expect(next(rot, ['P'])!.dayId).toBe('Pu');
    expect(next(rot, ['P', 'Pu', 'L'])).toEqual({ index: 4, dayId: 'U', restsBefore: 1 });
    expect(next(rot, ['P', 'Pu', 'L', 'U', 'L2'])).toEqual({ index: 0, dayId: 'P', restsBefore: 1 });
  });
  it('follows what was trained, even out of order', () => {
    expect(next(rot, ['P', 'L'])!.dayId).toBe('U');
    expect(next(rot, ['P', 'P'])!.dayId).toBe('Pu');
  });
  it('knows which repeat it is on', () => {
    const twice = ['P', 'Pu', 'L', 'P', 'Pu', 'L', R];
    expect(next(twice, ['P', 'Pu', 'L'])!.index).toBe(3);
    expect(next(twice, ['P', 'Pu', 'L', 'P', 'Pu', 'L'])).toEqual({ index: 0, dayId: 'P', restsBefore: 1 });
  });
  it('tells repeats with different successors apart', () => {
    const rot2 = ['A', 'B', 'A', 'C'];
    expect(next(rot2, ['A'])!.dayId).toBe('B');
    expect(next(rot2, ['A', 'B', 'A'])!.dayId).toBe('C');
  });
  it('ignores workouts outside the split', () => {
    expect(next(rot, ['P', null, 'other'])!.dayId).toBe('Pu');
  });
  it('has nothing next without training days', () => {
    expect(next([], ['P'])).toBeNull();
    expect(next([R, R], [])).toBeNull();
  });
});

it('rest is due only on the days right after the last workout', () => {
  expect([0, 1, 2].map((d) => restDue(1, d))).toEqual([false, true, false]);
  expect(restDue(2, 2)).toBe(true);
  expect(restDue(1, null)).toBe(false);
});

describe('ready-made splits', () => {
  const mine = [
    { id: '1', name: 'Push' },
    { id: '2', name: 'Pull' },
    { id: '3', name: 'Legs – Quad Focus' },
    { id: '4', name: 'Upper – Shoulder Focus' },
    { id: '5', name: 'Legs – Posterior Chain' },
  ];
  it('PPLRULR reuses all five existing days', () => {
    expect(matchTemplate(SPLIT_TEMPLATES[0], mine)).toEqual({ push: '1', pull: '2', legs: '3', upper: '4', lower: '5' });
  });
  it('asks for new days when none match', () => {
    expect(matchTemplate(SPLIT_TEMPLATES.find((x) => x.id === 'fr')!, mine)).toEqual({ full: null });
  });
  it('every slot refers to a day of its split', () => {
    for (const s of SPLIT_TEMPLATES) for (const k of s.slots) expect(k === R || s.days.some((d) => d.key === k)).toBe(true);
  });
});

it('shortens day names', () => {
  expect(shortName('Legs – Quad Focus')).toBe('Legs');
  expect(shortName('Full Body')).toBe('Full Body');
});

it('fills Lower with "Lower Body" before "Legs"', () => {
  const t = SPLIT_TEMPLATES.find((x) => x.id === 'ulr')!;
  const days = ['Legs', 'Upper Body', 'Lower Body'].map((name, i) => ({ id: String(i), name }));
  expect(matchTemplate(t, days)).toEqual({ upper: '1', lower: '2' });
});

it('keeps its place when the split is edited', () => {
  const all = () => true;
  const rot = ['P', 'Pu', 'L', R];
  const was = rot.map((slot, from) => ({ slot, from }));
  const after = (r: { slots: string[]; at: number }) => nextUp(r.slots, r.at)!.dayId;
  // Push was just done; a second Push at the end must not become the current slot
  expect(after(editRotation(rot, all, { position: 0, done: [0] }, [...was, { slot: 'P', from: null }], null))).toBe('Pu');
  expect(after(editRotation(rot, all, { position: 1, done: [0, 1] }, [was[1], was[0], was[2], was[3]], null))).toBe('P');
  // removing the day just done moves on to what followed it
  expect(after(editRotation(rot, all, { position: 0, done: [0] }, was.slice(1), null))).toBe('Pu');
  expect(after(editRotation(rot, all, { position: 1, done: [0, 1] }, [was[0], was[2], was[3]], null))).toBe('L');
});
it('archived days keep their slot through edits', () => {
  const raw = ['P', 'Pu', 'L', R];
  const visible = (x: string) => x !== 'L';
  const was = ['P', 'Pu', R].map((slot, from) => ({ slot, from }));
  expect(editRotation(raw, visible, { position: 1, done: [1] }, [...was, { slot: R, from: null }], null)).toEqual({ slots: ['P', 'Pu', 'L', R, R], at: 1, done: [1], since: null });
});
it('only slots really trained this round count as done', () => {
  expect(replay(['P', 'Pu', 'L', R], ['L']).done).toEqual([2]);
  expect(replay(['P', 'Pu', 'L', R], ['P', 'Pu', 'L', 'P']).done).toEqual([0]);
});
it('does not take an upper day for a shoulder day', () => {
  const t = SPLIT_TEMPLATES.find((x) => x.id === 'parts')!;
  expect(matchTemplate(t, [{ id: '4', name: 'Upper – Shoulder Focus' }]).shoulders).toBeNull();
});
