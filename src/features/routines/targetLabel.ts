/** "4 sets of 6–8 reps" */
export function targetLabel(re: { target_sets: number; min_reps: number | null; max_reps: number | null; target_seconds: number | null }) {
  const sets = `${re.target_sets} ${re.target_sets === 1 ? 'set' : 'sets'}`;
  if (re.target_seconds) return `${sets} of ${re.target_seconds}s`;
  if (re.min_reps == null && re.max_reps == null) return sets;
  const lo = re.min_reps ?? re.max_reps;
  const hi = re.max_reps ?? re.min_reps;
  return `${sets} of ${lo === hi ? lo : `${lo}–${hi}`} reps`;
}
