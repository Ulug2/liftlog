/**
 * The split as a repeating rotation: an ordered list of slots, each a training day
 * or a rest day. What comes next depends only on what was trained last, never on
 * the weekday. A training day may appear more than once (Push, Pull, Legs, Push…).
 */

import type { SavedRotation } from '../types/models';

export const REST = 'rest';

/** A routine_day id, or REST. */
export type Slot = string;

interface DayLike {
  id: string;
  scheduled_weekdays: number[];
}

/**
 * The rotation in effect for a routine.
 *  1. A saved rotation wins (slots for archived or deleted days drop out).
 *  2. Otherwise a complete weekday schedule from older versions is read Monday → Sunday,
 *     with empty weekdays as rest days.
 *  3. Otherwise the training days in order, without rest days.
 */
export function effectiveRotation(saved: SavedRotation | null | undefined, days: DayLike[]): Slot[] {
  const ids = new Set(days.map((d) => d.id));
  if (saved) return saved.slots.filter((s) => s === REST || ids.has(s));
  if (days.length && days.every((d) => d.scheduled_weekdays.length > 0)) {
    return [1, 2, 3, 4, 5, 6, 0].flatMap((w) => {
      const today = days.filter((d) => d.scheduled_weekdays.includes(w)).map((d) => d.id);
      return today.length ? today : [REST];
    });
  }
  return days.map((d) => d.id);
}

/** `at` and `done` of a saved rotation, counted in the visible slots only (hidden = archived days). */
export function savedPlace(saved: SavedRotation | null | undefined, days: DayLike[]): { position: number; done: number[] } {
  if (!saved || saved.at < 0) return { position: -1, done: [] };
  const ids = new Set(days.map((d) => d.id));
  const shown = (s: Slot) => s === REST || ids.has(s);
  const index = (raw: number) => saved.slots.slice(0, raw + 1).filter(shown).length - 1;
  return { position: index(saved.at), done: saved.done.filter((i) => shown(saved.slots[i])).map(index) };
}

/** Closest slot before `position` (going round) that holds this day, or -1. */
export function stepBack(rotation: Slot[], position: number, dayId: string | null): number {
  for (let step = 1; dayId && step <= rotation.length; step++) {
    const i = (position - step + rotation.length * 2) % rotation.length;
    if (rotation[i] === dayId) return i;
  }
  return -1;
}

/**
 * Replays completed workouts (oldest first) from `start`: each one moves the position
 * forward to the next slot with that training day. `done` = slots trained in this round.
 */
export function replay(rotation: Slot[], trained: (string | null)[], start: { position: number; done: number[] } = { position: -1, done: [] }): { position: number; done: number[] } {
  let { position, done } = start;
  done = [...done];
  for (const id of trained) {
    if (!id || id === REST) continue;
    for (let step = 1; step <= rotation.length; step++) {
      const i = (position + step) % rotation.length;
      if (rotation[i] !== id) continue;
      if (i <= position) done = [];
      position = i;
      done.push(i);
      break;
    }
  }
  return { position, done };
}

/**
 * New saved rotation after an edit. `next` is the visible split after the edit; `from` is each
 * slot's index before it (null = new). The split stays where it was: adding a repeat of the
 * day just trained doesn't jump to it. Archived days keep their place.
 */
export function editRotation(
  raw: Slot[],
  isVisible: (slot: Slot) => boolean,
  place: { position: number; done: number[] },
  next: { slot: Slot; from: number | null }[],
  since: SavedRotation['since'],
): SavedRotation {
  const items: { slot: Slot; from: number | null }[] = [...next];
  // Put hidden slots back after the visible slot they used to follow
  let before = -1;
  let anchor: { slot: Slot; from: number | null } | null = null;
  for (const slot of raw) {
    if (isVisible(slot)) {
      before++;
      anchor = items.find((x) => x.from === before) ?? anchor;
    } else {
      const hidden = { slot, from: null };
      items.splice(anchor ? items.indexOf(anchor) + 1 : 0, 0, hidden);
      anchor = hidden;
    }
  }
  // The slot we were on, or if it was removed, the closest one before it that is still there
  let at = -1;
  for (let p = place.position; p >= 0 && at < 0; p--) at = items.findIndex((x) => x.from === p);
  const done = place.done.map((p) => items.findIndex((x) => x.from === p)).filter((i) => i >= 0);
  return { slots: items.map((x) => x.slot), at, done, since };
}

export interface NextUp {
  /** slot index of the next training day */
  index: number;
  dayId: string;
  /** rest days between the last workout and the next one */
  restsBefore: number;
}

export function nextUp(rotation: Slot[], position: number): NextUp | null {
  let restsBefore = 0;
  for (let step = 1; step <= rotation.length; step++) {
    const i = (position + step) % rotation.length;
    if (rotation[i] !== REST) return { index: i, dayId: rotation[i], restsBefore: position < 0 ? 0 : restsBefore };
    restsBefore++;
  }
  return null;
}

/** Is today one of the rest days that follow the last workout? */
export function restDue(restsBefore: number, daysSinceLast: number | null) {
  return daysSinceLast != null && daysSinceLast >= 1 && daysSinceLast <= restsBefore;
}

/* ------------------------------ Ready-made splits ------------------------------ */

interface TemplateDay {
  key: string;
  name: string;
  focus: string;
  /** which existing days can fill this slot */
  match: RegExp;
}

export interface SplitTemplate {
  id: string;
  name: string;
  detail: string;
  days: TemplateDay[];
  /** keys of `days`, or REST */
  slots: string[];
}

const push: TemplateDay = { key: 'push', name: 'Push', focus: 'Chest, shoulders, triceps', match: /\bpush\b/i };
const pull: TemplateDay = { key: 'pull', name: 'Pull', focus: 'Back, biceps', match: /\bpull\b/i };
const legs: TemplateDay = { key: 'legs', name: 'Legs', focus: 'Quads, hamstrings, calves', match: /\b(legs?|lower)\b/i };
const upper: TemplateDay = { key: 'upper', name: 'Upper', focus: 'Chest, back, shoulders, arms', match: /\bupper\b/i };
const lower: TemplateDay = { key: 'lower', name: 'Lower', focus: 'Hamstrings, glutes, calves', match: /\b(lower|legs?)\b/i };
const full: TemplateDay = { key: 'full', name: 'Full Body', focus: 'Whole body', match: /\bfull\b/i };
const part = (name: string, focus: string, match: RegExp): TemplateDay => ({ key: name.toLowerCase(), name, focus, match });

export const SPLIT_TEMPLATES: SplitTemplate[] = [
  { id: 'pplrulr', name: 'PPL + Upper/Lower', detail: '5 workouts, 2 rest days', days: [push, pull, legs, upper, lower], slots: ['push', 'pull', 'legs', REST, 'upper', 'lower', REST] },
  { id: 'pplr', name: 'Push Pull Legs', detail: '3 workouts, 1 rest day', days: [push, pull, legs], slots: ['push', 'pull', 'legs', REST] },
  { id: 'pplpplr', name: 'Push Pull Legs, twice', detail: '6 workouts, 1 rest day', days: [push, pull, legs], slots: ['push', 'pull', 'legs', 'push', 'pull', 'legs', REST] },
  { id: 'ulr', name: 'Upper Lower', detail: '2 workouts, 1 rest day', days: [upper, lower], slots: ['upper', 'lower', REST] },
  { id: 'fr', name: 'Full Body', detail: 'Every other day', days: [full], slots: ['full', REST] },
  {
    id: 'parts',
    name: 'One body part a day',
    detail: '5 workouts, 2 rest days',
    days: [
      part('Chest', 'Chest', /\bchest\b/i),
      part('Back', 'Back', /\bback\b/i),
      legs,
      part('Shoulders', 'Shoulders', /\b(shoulders?|delts?)\b/i),
      part('Arms', 'Biceps, triceps', /\barms?\b/i),
    ],
    slots: ['chest', 'back', 'legs', REST, 'shoulders', 'arms', REST],
  },
];

/**
 * Which existing training day fills each template day (null = a new day is needed).
 * Each existing day is used once. Matching looks at the short name only,
 * so "Upper – Shoulder Focus" is an upper day, not a shoulder day.
 */
export function matchTemplate(template: SplitTemplate, days: { id: string; name: string }[]): Record<string, string | null> {
  const used = new Set<string>();
  const out: Record<string, string | null> = {};
  for (const d of template.days) {
    // Best match first: "Lower", then "Lower Body", then anything else that fits ("Legs")
    const free = days.filter((x) => !used.has(x.id)).map((x) => ({ x, name: shortName(x.name).toLowerCase(), full: x.name.trim().toLowerCase() }));
    const want = d.name.toLowerCase();
    const hit = (free.find((f) => f.full === want) ?? free.find((f) => f.name === want) ?? free.find((f) => f.name.startsWith(want)) ?? free.find((f) => d.match.test(f.name)))?.x;
    if (hit) used.add(hit.id);
    out[d.key] = hit?.id ?? null;
  }
  return out;
}

/** "Legs – Quad Focus" → "Legs" */
export const shortName = (name: string) => name.split(/\s+[–—-]\s+|:/)[0].trim() || name;
/** One letter for the split strip. */
export const slotLetter = (name: string) => (name.trim()[0] ?? '?').toUpperCase();
