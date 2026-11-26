import type { ContentSummary } from '../api/types';

// Test entries for the TestFlight build (owner, 25 Nov): the production build shows only published
// content, so test items go through draft, review and approval like real ones. They are marked so
// they can be found and taken down in one step before launch.

export const TEST_TITLE_PREFIX = 'TEST · ';
export const TEST_ID_PREFIX = 'test-';

export const isTestTitle = (title: string | null | undefined) => !!title && title.startsWith(TEST_TITLE_PREFIX);

/** "Late night picks" → "TEST · Late night picks" (once). */
export const testTitle = (title: string) =>
  isTestTitle(title.trim()) ? title.trim() : `${TEST_TITLE_PREFIX}${title.trim()}`;

/** "late-night-picks" → "test-late-night-picks" (once), within the 80-character id limit. */
export const testId = (id: string) => (id.startsWith(TEST_ID_PREFIX) ? id : `${TEST_ID_PREFIX}${id}`).slice(0, 80);

export type Plan = 'unpublish' | 'discard' | 'nothing' | 'skip';

type Marked = Pick<ContentSummary, 'title' | 'id' | 'needsReview'>;

/**
 * A test entry carries BOTH marks: its id starts with "test-" AND its title (the draft's title when it
 * has a draft, else live's) starts with "TEST · ". Seeded Release 1 content (it needs clinical review,
 * so it has seed provenance) never counts, whatever its title. Ids never change, so a real item can't
 * become a test item by a title edit alone.
 */
export const isTestItem = (i: Marked) => i.id.startsWith(TEST_ID_PREFIX) && isTestTitle(i.title) && !i.needsReview;

/** Carries one test mark but not both (or is seeded): listed so a person can check it, never touched. */
export const looksLikeTest = (i: Marked) => !isTestItem(i) && (i.id.startsWith(TEST_ID_PREFIX) || isTestTitle(i.title));

/** What taking a test item down means: unpublish a live one, discard the draft of one never published. */
export function planFor(i: ContentSummary): Plan {
  if (!isTestItem(i)) return 'skip';
  if (i.liveVersion > 0) return i.retired ? 'nothing' : 'unpublish';
  return i.draftState ? 'discard' : 'nothing';
}
