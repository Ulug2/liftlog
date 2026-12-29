import { expect, it } from 'vitest';
import { searchItems } from '../../utils/search';

const all = ['Barbell Bench Press', 'Incline Dumbbell Press', 'Biangular Lat Pulldown', 'Weighted Pull-Ups', 'Lateral Raises', 'Leg Press'];
const find = (q: string) => searchItems(all, q, (x) => x);

it('finds exact and partial words', () => {
  expect(find('bench')).toEqual(['Barbell Bench Press']);
  expect(find('press').length).toBe(3);
  expect(find('')).toEqual(all);
});
it('forgives typos', () => {
  expect(find('benhc')).toContain('Barbell Bench Press');
  expect(find('dumbell')).toEqual(['Incline Dumbbell Press']);
  expect(find('laterl')).toEqual(['Lateral Raises']);
  expect(find('puldown')).toContain('Biangular Lat Pulldown');
});
it('ignores hyphens and spacing', () => {
  expect(find('pullups')).toContain('Weighted Pull-Ups');
});
it('does not match unrelated words', () => {
  expect(find('squat')).toEqual([]);
});
