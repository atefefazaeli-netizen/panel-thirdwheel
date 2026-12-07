import { describe, expect, it } from 'vitest';
import { durationOfMinutes, withListingFields } from './listing';

describe('fields Explore needs to list an item (7 Dec)', () => {
  it('turns minutes into a time line', () => {
    expect(durationOfMinutes(5)).toBe('5 min');
    expect(durationOfMinutes(60)).toBe('1 hr');
    expect(durationOfMinutes(75)).toBe('1 hr 15 min');
    expect(durationOfMinutes(0)).toBe('');
    expect(durationOfMinutes(undefined)).toBe('');
  });

  it('fills meta, duration and vibes when missing and keeps them when set', () => {
    expect(withListingFields({ title: 'A', minutes: 20 })).toEqual({
      title: 'A',
      minutes: 20,
      meta: '',
      duration: '20 min',
      vibes: [],
    });
    expect(withListingFields({ minutes: 20, meta: '10 questions', duration: '15–20 min', vibes: ['fun'] })).toEqual({
      minutes: 20,
      meta: '10 questions',
      duration: '15–20 min',
      vibes: ['fun'],
    });
    // An empty time is replaced from the minutes; a cook item with no time yet stays empty.
    expect(withListingFields({ minutes: 10, duration: ' ' }).duration).toBe('10 min');
    expect(withListingFields({ minutes: 0 }).duration).toBe('');
  });
});
