// QC 24 panel A2 (owner, 12 Dec): "Shows only when" takes several values (spi-q22 is Spicy AND
// long distance); every value must apply. Old items keep one string and read as before.
import { describe, expect, it } from 'vitest';
import interests from '@/mocks/data/content-interests.json';
import specJson from '@/mocks/data/content-limits.json';
import { hasOnly, onlyList, onlyStored, type ContentSnapshot, type InterestCatalog } from '../api/types';
import { formToSnapshot, snapshotToForm } from '../schemas/editor';
import { convertEntry } from './data-entry';
import { isSpicy, withoutDroppedAdvice, type ContentLimitsSpec } from './limits';

const snap = (only: unknown): ContentSnapshot =>
  ({ catalog: { title: 'x', category: 'talk', minutes: 10, only }, body: {} }) as unknown as ContentSnapshot;
const roundTrip = (s: ContentSnapshot, only?: ReturnType<typeof onlyList>) => {
  const v = snapshotToForm(s);
  return formToSnapshot({ ...v, catalog: { ...v.catalog, ...(only ? { only } : {}) } }).catalog;
};

describe('Shows only when: one value or several (QC 24 panel A2)', () => {
  it('reads both forms, known values only, in a fixed order', () => {
    expect(onlyList('ld')).toEqual(['ld']);
    expect(onlyList(['ld', 'spicy', 'ld', 'nope'])).toEqual(['spicy', 'ld']);
    expect(onlyList(null)).toEqual([]);
    expect(hasOnly(['spicy', 'ld'], 'ld')).toBe(true);
    expect(hasOnly('kids', 'ld')).toBe(false);
  });

  it('stores none as left out, one as the string older apps read, several as a list', () => {
    expect(onlyStored([])).toBeUndefined();
    expect(onlyStored(['kids'])).toBe('kids');
    expect(onlyStored(['ld', 'spicy'])).toEqual(['spicy', 'ld']);
  });

  it('the editor keeps an old single value as it is, and saves several as a list', () => {
    expect(snapshotToForm(snap('ld')).catalog.only).toEqual(['ld']);
    expect(roundTrip(snap('ld')).only).toBe('ld');
    expect(snapshotToForm(snap(['spicy', 'ld'])).catalog.only).toEqual(['spicy', 'ld']);
    expect(roundTrip(snap(['spicy', 'ld'])).only).toEqual(['spicy', 'ld']);
    expect(roundTrip(snap('kids'), ['kids', 'ld']).only).toEqual(['kids', 'ld']);
    expect(roundTrip(snap('kids'), [])).not.toHaveProperty('only');
  });

  it('an item with Spicy among its values is Spicy', () => {
    expect(isSpicy({ only: ['spicy', 'ld'] })).toBe(true);
    expect(isSpicy({ only: ['ld', 'kids'] })).toBe(false);
    expect(isSpicy({ only: 'spicy' })).toBe(true);
  });

  it('the data-entry file: long-distance only and parents only together store both', () => {
    const spec = withoutDroppedAdvice(specJson as unknown as ContentLimitsSpec);
    const row = convertEntry(
      {
        id: 'KNO-T90',
        type: 'quiz',
        world: 'Know Me',
        category: 'A little about me',
        template: 'Pick one',
        skin: 'normal',
        title: 'Made-up entry',
        description: 'A line under the title.',
        image: 'images/KNO-T90.png',
        interests: [],
        works_apart: true,
        show_to: {
          couple_types: ['woman_man', 'two_women', 'two_men'],
          stages: ['new', 'building', 'long_term'],
          long_distance_only: true,
          living_together_only: false,
          parents_only: true,
        },
        content: {
          questions: Array.from({ length: 5 }, (_, i) => ({ question: `Q${i + 1}`, options: ['a', 'b', 'c'] })),
        },
      },
      { spec, interests: interests as InterestCatalog },
    );
    expect(row.problems).toEqual([]);
    expect(row.item!.catalog).toMatchObject({ only: ['kids', 'ld'] });
  });
});
