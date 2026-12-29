/** Forgiving search: every typed word must match some word, allowing small typos. */

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

/** Edit distance with swapped neighbours counted once. */
function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

/** 0 = no match; higher = better. */
function wordScore(term: string, words: string[]): number {
  let best = 0;
  const allowed = term.length >= 7 ? 2 : term.length >= 4 ? 1 : 0;
  for (const w of words) {
    if (w === term) return 4;
    if (w.startsWith(term)) best = Math.max(best, 3);
    else if (w.includes(term)) best = Math.max(best, 2);
    // Compare with the start of the word too, so half-typed words with a typo still match
    else if (allowed && Math.min(distance(term, w), distance(term, w.slice(0, term.length))) <= allowed) best = Math.max(best, 1);
  }
  return best;
}

export function searchItems<T>(items: T[], query: string, text: (item: T) => string): T[] {
  const terms = norm(query);
  if (!terms.length) return items;
  const scored = items.map((item) => {
    const words = norm(text(item));
    const joined = words.join('');
    const scores = terms.map((t) => wordScore(t, words) || (joined.includes(t) ? 2 : 0));
    return { item, score: scores.every(Boolean) ? scores.reduce((a, b) => a + b, 0) : 0 };
  });
  return scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((s) => s.item);
}
