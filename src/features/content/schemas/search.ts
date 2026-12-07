import { z } from 'zod';
import { optionalBool, optionalEnum, optionalString, pageSearch } from '@/lib/search';

export const contentSearchSchema = z.object({
  pillar: optionalEnum(['quiz', 'play', 'do']),
  q: optionalString,
  state: optionalEnum(['live', 'editing', 'in_review', 'changes_requested', 'retired']),
  category: optionalString,
  /** An Explore category's id (owner, 7 Dec). */
  categoryId: optionalString,
  type: optionalString,
  only: optionalEnum(['spicy', 'kids', 'ld', 'opt-in']),
  /** "true": only items whose live content needs clinical review (seeded provenance). */
  needsReview: optionalBool,
  ...pageSearch,
});
export type ContentSearch = z.infer<typeof contentSearchSchema>;

/** Review queue filter by provenance source ("panel" = made in the panel, no seed provenance). */
export const REVIEW_SOURCES = ['figma-board', 'release1-bundle', 'panel'] as const;
export const reviewSearchSchema = z.object({
  id: optionalString,
  source: z.enum(REVIEW_SOURCES).optional().catch(undefined),
  ...pageSearch,
});

/** Categories screen (owner, 7 Dec): the tab and the world (scope) on show. */
export const categoriesSearchSchema = z.object({
  tab: optionalEnum(['quiz', 'play', 'do']),
  scope: optionalString,
});

export const itemSearchSchema = z.object({
  tab: optionalEnum(['catalog', 'content', 'cards', 'steps', 'deck', 'history']),
});

/** New item: the template first (GET admin/content/limits), then its skin where it has both. */
export const newItemSearchSchema = z.object({
  template: optionalString,
  skin: optionalEnum(['light', 'spicy']),
});
