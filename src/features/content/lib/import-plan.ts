// What an import sends, item by item, after the server's dry run (owner, 2 Dec): new items go in;
// an existing item whose draft would be replaced goes in only when someone ticks it; an entry that
// matches what the item already holds is skipped, so loading the same file twice changes nothing.

import type { ContentImportItem, ContentImportItemResult, ContentItem, ContentSnapshot } from '../api/types';

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v);

/** Deep equality that ignores key order (the server may store keys in its own order). */
export function sameJson(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) || Array.isArray(b))
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => sameJson(x, b[i]));
  if (isObj(a) || isObj(b)) {
    if (!isObj(a) || !isObj(b)) return false;
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    return [...keys].every((k) => sameJson(a[k], b[k]));
  }
  return a === b;
}

/**
 * The entry holds nothing new for this item: every catalog key it sends already reads the same,
 * the body is the same, and no new picture is coming (or the item has one).
 */
export function isUnchanged(item: ContentImportItem, existing: ContentItem, withImage: boolean): boolean {
  const snap: ContentSnapshot | null = existing.draft?.snapshot ?? existing.live;
  if (!snap) return false;
  const catalog = (snap.catalog ?? {}) as Json;
  const sameCatalog = Object.entries(item.catalog).every(([k, v]) => sameJson(v, catalog[k]));
  const sameBody = sameJson(item.body ?? {}, snap.body ?? {});
  return sameCatalog && sameBody && (!withImage || !!catalog.photo);
}

export type ImportDecision =
  | { send: true; why: 'new' | 'update' | 'overwrite' | 'replace' }
  | { send: false; why: 'rejected' | 'unchanged' | 'draft-kept' | 'live-kept' | 'not-checked' };

/**
 * Whether a checked row goes into the import. QC 24 B7: a live item of another tab or type (the
 * check says `replacedLive`) goes in only when someone ticks "Replace the live item" (`replace`).
 */
export function decide(
  result: ContentImportItemResult | undefined,
  opts: { unchanged: boolean; overwrite: boolean; replace?: boolean },
): ImportDecision {
  if (!result) return { send: false, why: 'not-checked' };
  if (result.status === 'rejected') return { send: false, why: 'rejected' };
  if (result.status === 'created') return { send: true, why: 'new' };
  if (result.replacedLive != null)
    return opts.replace ? { send: true, why: 'replace' } : { send: false, why: 'live-kept' };
  if (opts.unchanged) return { send: false, why: 'unchanged' };
  if (result.replacedDraft)
    return opts.overwrite ? { send: true, why: 'overwrite' } : { send: false, why: 'draft-kept' };
  return { send: true, why: 'update' };
}

export const DECISION_LABEL: Record<ImportDecision['why'], string> = {
  new: 'Imports as a new item',
  update: 'Imports as a new draft of the live item',
  overwrite: 'Imports and replaces its draft',
  replace: 'Replaces the live item: unpublished until its new type is approved',
  'live-kept': 'Skipped: live in another type (tick Replace the live item to change it)',
  rejected: 'Skipped: the server rejects it',
  unchanged: 'Skipped: nothing new',
  'draft-kept': 'Skipped: keeps its current draft',
  'not-checked': 'Check against the server first',
};
