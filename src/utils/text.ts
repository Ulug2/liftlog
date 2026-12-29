/** Join the parts that exist into one readable line: "Barbell, 4 sets of 6–8, rest 3:00". */
export const meta = (...parts: (string | number | null | undefined | false)[]) => parts.filter((p) => p || p === 0).join(', ');

/** "5 exercises: chest, triceps" */
export const dayMeta = (count: number, focus: string | null | undefined) => {
  const n = count ? `${count} ${count === 1 ? 'exercise' : 'exercises'}` : 'No exercises yet';
  return focus ? `${n}: ${plain(focus)}` : n;
};

/** Older notes and imports use "Chest · Shoulders"; show them as a normal list. */
export const plain = (s: string | null | undefined) => (s ?? '').replace(/\s*[·•]\s*/g, ', ');
