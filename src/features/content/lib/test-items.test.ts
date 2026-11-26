import { describe, expect, it } from 'vitest';
import type { ContentSummary } from '../api/types';
import { isTestItem, looksLikeTest, planFor, testId, testTitle } from './test-items';

const row = (over: Partial<ContentSummary>): ContentSummary => ({
  id: 'test-sample',
  code: null,
  pillar: 'quiz',
  kind: 'quiz-turn',
  title: 'TEST · Sample',
  category: null,
  type: null,
  only: null,
  liveVersion: 0,
  draftState: 'in_review',
  retired: false,
  rev: 0,
  needsReview: false,
  held: false,
  updatedAt: '2026-11-26T00:00:00.000Z',
  ...over,
});

describe('test entries: how Remove test items picks them', () => {
  it('needs both marks: a test- id and a "TEST · " title', () => {
    expect(isTestItem(row({}))).toBe(true);
    expect(isTestItem(row({ id: 'my-perfect-day' }))).toBe(false); // a real item retitled TEST
    expect(isTestItem(row({ title: 'Sample' }))).toBe(false); // a test- id, a normal title
    expect(isTestItem(row({ title: 'TEST Sample' }))).toBe(false); // not the exact prefix
    expect(isTestItem(row({ needsReview: true }))).toBe(false); // seeded content, never
  });

  it('lists one-mark items so a person can check them, and never acts on them', () => {
    expect(looksLikeTest(row({ id: 'my-perfect-day' }))).toBe(true);
    expect(planFor(row({ id: 'my-perfect-day', liveVersion: 3 }))).toBe('skip');
    expect(looksLikeTest(row({ id: 'blind-taste-test', title: 'Blind taste test' }))).toBe(false);
  });

  it('unpublishes live test items, discards never-published drafts, leaves hidden ones', () => {
    expect(planFor(row({ liveVersion: 1 }))).toBe('unpublish');
    expect(planFor(row({ liveVersion: 1, retired: true }))).toBe('nothing');
    expect(planFor(row({ liveVersion: 0, draftState: 'editing' }))).toBe('discard');
    expect(planFor(row({ liveVersion: 0, draftState: null }))).toBe('nothing');
  });

  it('marks new items once', () => {
    expect(testTitle('Late night picks')).toBe('TEST · Late night picks');
    expect(testTitle('TEST · Late night picks')).toBe('TEST · Late night picks');
    expect(testId('late-night-picks')).toBe('test-late-night-picks');
    expect(testId('test-late-night-picks')).toBe('test-late-night-picks');
  });
});
