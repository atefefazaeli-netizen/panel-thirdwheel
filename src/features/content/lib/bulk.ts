// QC 24 (owner, 12 Dec): bulk submit and approve (B4), save and publish (B6), and several pictures
// per upload (B5). The server's rate limit answers 429 to calls ~0.7 s apart, so one request now
// carries many items. Older servers have no bulk routes: the panel falls back to one call per item.
import { ApiError, errorMessage } from '@/lib/api';
import type { ContentImage, ContentImageRow } from '../api/content-api';
import type { ContentBulkResult, ContentBulkRow, ContentItem, ContentSummary } from '../api/types';
import type { ActionState } from './workflow';

/** The server has no such route (an older API): 404 or 405 without a content code. */
export const noBulkRoute = (e: unknown): boolean =>
  e instanceof ApiError && (e.status === 404 || e.status === 405) && e.code !== 'CONTENT_NOT_FOUND';

/** `xs` in parts of at most `n`. */
export function chunks<T>(xs: readonly T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
}

/** A single-item answer as a bulk row. */
export function rowOf(id: string, r: PromiseSettledResult<ContentItem>): ContentBulkRow {
  if (r.status === 'fulfilled')
    return {
      id,
      ok: true,
      rev: r.value.rev,
      draftState: r.value.draft?.state ?? null,
      liveVersion: r.value.liveVersion,
    };
  const e = r.reason;
  const details =
    e instanceof ApiError && Array.isArray(e.details)
      ? e.details.filter((d): d is string => typeof d === 'string')
      : [];
  return {
    id,
    ok: false,
    ...(e instanceof ApiError && e.status != null ? { status: e.status } : {}),
    ...(e instanceof ApiError && e.code ? { code: e.code } : {}),
    message: errorMessage(e),
    ...(details.length ? { details } : {}),
  };
}

const total = (results: ContentBulkRow[]): ContentBulkResult => {
  const done = results.filter((r) => r.ok).length;
  return { results, done, refused: results.length - done };
};

/**
 * Runs a bulk action in parts of `max` items. When the server has no bulk route it runs `single`
 * for each item in turn instead (an error in one never stops the rest). Rows come back in order.
 */
export async function runBulk<T extends { id: string }>(
  items: readonly T[],
  max: number,
  bulk: (part: readonly T[]) => Promise<ContentBulkResult>,
  single: (item: T) => Promise<ContentItem>,
): Promise<ContentBulkResult> {
  const rows: ContentBulkRow[] = [];
  let parts = chunks(items, max);
  try {
    for (const part of parts) {
      rows.push(...(await bulk(part)).results);
      parts = parts.slice(1);
    }
  } catch (e) {
    if (!noBulkRoute(e)) throw e;
    for (const item of parts.flat()) {
      const [r] = await Promise.allSettled([single(item)]);
      rows.push(rowOf(item.id, r!));
    }
  }
  return total(rows);
}

/** Which drafts a bulk submit sends: those not in review yet. */
export const submittable = <T extends Pick<ContentSummary, 'draftState'>>(rows: readonly T[]): T[] =>
  rows.filter((r) => r.draftState === 'editing' || r.draftState === 'changes_requested');

/**
 * QC 24 B6: "Save and publish" in the editor, for staff who edit, submit and approve. Hidden for
 * held content (it keeps the review with its confirmation) and for a draft already in review (the
 * Approve button is there). It saves the form when there are edits, else publishes the draft.
 */
export function publishActionFor(
  item: Pick<ContentItem, 'draft' | 'heldMatch'>,
  permissions: readonly string[],
  opts: { dirty: boolean; valid?: boolean; busy?: boolean; stale?: boolean },
): ActionState {
  const can = ['content.edit', 'content.submit', 'content.approve'].every((p) => permissions.includes(p));
  const state = item.draft?.state ?? null;
  if (!can || item.heldMatch || state === 'in_review' || (!state && !opts.dirty))
    return { visible: false, enabled: false };
  if (opts.stale) return { visible: true, enabled: false, reason: 'Changed by someone else: load the latest first' };
  if (opts.dirty && opts.valid === false) return { visible: true, enabled: false, reason: 'Fix the errors first' };
  if (opts.busy) return { visible: true, enabled: false, reason: 'Working' };
  return { visible: true, enabled: true };
}

/**
 * QC 24 B5: uploads each distinct file once, `max` per request (`many`). When a several-file
 * request fails (an older server takes one `file` only, a proxy refuses the size, a network error)
 * it goes on one file per request (`one`). Each file maps to its uploaded image, or null when that
 * file failed; one failure never stops the others.
 */
export async function uploadFiles(
  files: readonly File[],
  opts: {
    max: number;
    many: (part: readonly File[]) => Promise<{ items: ContentImageRow[] }>;
    one: (file: File) => Promise<ContentImage>;
    onProgress?: (done: number, total: number) => void;
  },
): Promise<Map<File, ContentImage | null>> {
  const unique = [...new Set(files)];
  const out = new Map<File, ContentImage | null>();
  let several = opts.max > 1;
  for (const part of chunks(unique, opts.max)) {
    if (several) {
      try {
        const res = await opts.many(part);
        part.forEach((f, i) => {
          const row = res.items[i];
          out.set(f, row?.ok ? row : null);
        });
        opts.onProgress?.(out.size, unique.length);
        continue;
      } catch {
        several = false;
      }
    }
    for (const f of part) {
      try {
        out.set(f, await opts.one(f));
      } catch {
        out.set(f, null);
      }
      opts.onProgress?.(out.size, unique.length);
    }
  }
  return out;
}
