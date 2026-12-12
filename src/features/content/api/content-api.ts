import type { ExploreCategory } from '../lib/categories';
import type { Tab } from '../lib/entry';
import type { ContentLimitsSpec, LimitReport } from '../lib/limits';
import { api, normalizePage, type Paginated } from '@/lib/api';
import type {
  ContentBulkResult,
  ContentChange,
  ContentFacets,
  InterestCatalog,
  ContentImportItem,
  ContentImportResult,
  ContentItem,
  ContentListQuery,
  ContentSnapshot,
  ContentSummary,
  ContentVersion,
  ContentVersionDetail,
  CreateContentInput,
} from './types';

const enc = encodeURIComponent;

/** POST admin/content/media (owner, 1 Dec): an uploaded content image. */
export interface ContentImage {
  id: string;
  /** What `catalog.photo` saves: `content/media/<id>.<ext>`. */
  path?: string;
  url: string;
  contentType: string;
  size: number;
  width: number;
  height: number;
}

/** QC 24 B5: one row of a several-picture upload (`files`), named by the file name sent. */
export type ContentImageRow =
  ({ name: string; ok: true } & ContentImage) | { name: string; ok: false; code: string; message: string };

/** QC 24 B4: the most items one bulk call takes (the server's MAX_BULK). */
export const BULK_MAX = 100;
/** QC 24 B5: the most pictures one upload takes (the server's MAX_MEDIA_FILES). */
export const UPLOAD_MAX_FILES = 10;

export const contentApi = {
  /** An item's picture: PNG, JPEG or WebP; the server checks it by its bytes and strips metadata. */
  uploadImage: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    // 30 uploads a minute on the server: a busy minute waits instead of failing.
    return api.upload<ContentImage>('admin/content/media', form, { timeoutMs: 60_000, waitOnRateLimit: true });
  },
  /**
   * QC 24 B5: up to UPLOAD_MAX_FILES pictures in one request (`files`), one row per file in order;
   * a refused picture never stops the others. An older server answers 400 (unexpected field).
   */
  uploadImages: (files: readonly File[]) => {
    const form = new FormData();
    for (const f of files) form.append('files', f, f.name);
    return api.upload<{ items: ContentImageRow[] }>('admin/content/media', form, {
      timeoutMs: 120_000,
      waitOnRateLimit: true,
    });
  },
  /** An uploaded image, live or not, for the panel's own preview. */
  image: (file: string) => api.blob(`admin/content/media/${file}`),
  list: async (q: ContentListQuery, opts: { waitOnRateLimit?: boolean } = {}): Promise<Paginated<ContentSummary>> =>
    normalizePage(await api.get('admin/content', { query: { ...q }, ...opts })),
  facets: () => api.get<ContentFacets>('admin/content/facets'),
  /** The app's onboarding interests (catalog.interests values). 404 on a server without it. */
  interests: () => api.get<InterestCatalog>('admin/content/interests'),
  /** The content panel limits per template: the template form and its checks are built from it. */
  limits: () => api.get<ContentLimitsSpec>('admin/content/limits'),
  /** Live content that breaks its template's limits (reported only). */
  limitReport: () => api.get<LimitReport>('admin/content/limits/report'),
  get: (id: string, opts: { waitOnRateLimit?: boolean } = {}) => api.get<ContentItem>(`admin/content/${enc(id)}`, opts),
  create: (input: CreateContentInput) => api.post<ContentItem>('admin/content', input),
  // Every write on an item carries the `rev` the editor last read (409 CONTENT_CONFLICT when it moved).
  saveDraft: (id: string, snapshot: ContentSnapshot, expectedRev: number) =>
    api.put<ContentItem>(`admin/content/${enc(id)}/draft`, { snapshot, expectedRev }),
  discardDraft: (id: string, expectedRev: number) =>
    api.delete<ContentItem>(`admin/content/${enc(id)}/draft`, undefined, { query: { expectedRev } }),
  submit: (id: string, expectedRev: number, note?: string) =>
    api.post<ContentItem>(`admin/content/${enc(id)}/submit`, { expectedRev, ...(note ? { note } : {}) }),
  /** `expectedRev` = the revision of the draft the clinician reviewed. */
  approve: (id: string, expectedRev: number, opts: { note?: string; acknowledgeHeld?: boolean } = {}) =>
    api.post<ContentItem>(`admin/content/${enc(id)}/approve`, {
      expectedRev,
      ...(opts.note ? { note: opts.note } : {}),
      ...(opts.acknowledgeHeld ? { acknowledgeHeld: true } : {}),
    }),
  /**
   * QC 24 B6: save (when `snapshot` is sent), submit and approve in one call, for staff with edit,
   * submit and approve. Held content is refused (409 HELD_CONTENT): it keeps its review.
   */
  publish: (id: string, expectedRev: number, opts: { snapshot?: ContentSnapshot; note?: string } = {}) =>
    api.post<ContentItem>(`admin/content/${enc(id)}/publish`, {
      expectedRev,
      ...(opts.snapshot ? { snapshot: opts.snapshot } : {}),
      ...(opts.note ? { note: opts.note } : {}),
    }),
  /** QC 24 B4: send up to BULK_MAX drafts for review in one request; one row per item. */
  bulkSubmit: (items: readonly { id: string; expectedRev: number }[], note?: string) =>
    api.post<ContentBulkResult>(
      'admin/content/bulk-submit',
      { items, ...(note ? { note } : {}) },
      { waitOnRateLimit: true },
    ),
  /** QC 24 B4: approve up to BULK_MAX drafts in review; a held one needs its own `acknowledgeHeld`. */
  bulkApprove: (items: readonly { id: string; expectedRev: number; acknowledgeHeld?: boolean }[], note?: string) =>
    api.post<ContentBulkResult>(
      'admin/content/bulk-approve',
      { items, ...(note ? { note } : {}) },
      { waitOnRateLimit: true },
    ),
  requestChanges: (id: string, expectedRev: number, note: string) =>
    api.post<ContentItem>(`admin/content/${enc(id)}/request-changes`, { note, expectedRev }),
  unpublish: (id: string, expectedRev: number) =>
    api.post<ContentItem>(`admin/content/${enc(id)}/unpublish`, { expectedRev }),
  restore: (id: string, expectedRev: number) =>
    api.post<ContentItem>(`admin/content/${enc(id)}/restore`, { expectedRev }),
  /**
   * Proposed with the server (7 Dec): deletes a record that isn't live (unpublished or never approved).
   * 204; 409 CONTENT_LIVE for a live one. Its id is free again at once.
   */
  remove: (id: string, expectedRev: number) =>
    api.delete<void>(`admin/content/${enc(id)}`, undefined, { query: { expectedRev }, waitOnRateLimit: true }),
  versions: (id: string) => api.get<ContentVersion[]>(`admin/content/${enc(id)}/versions`),
  version: (id: string, version: number) =>
    api.get<ContentVersionDetail>(`admin/content/${enc(id)}/versions/${version}`),
  rollback: (id: string, version: number, expectedRev: number, note?: string) =>
    api.post<ContentItem>(`admin/content/${enc(id)}/rollback`, { version, expectedRev, ...(note ? { note } : {}) }),
  changes: async (id: string, page = 1, limit = 20): Promise<Paginated<ContentChange>> =>
    normalizePage(await api.get(`admin/content/${enc(id)}/changes`, { query: { page, limit } })),
  // Explore categories (owner, 7 Dec). Requested of the server; the mock stands in until it ships.
  categories: () => api.get<{ items: ExploreCategory[] }>('admin/content/categories', { waitOnRateLimit: true }),
  createCategory: (input: { tab: Tab; scope: string; name: string }) =>
    api.post<ExploreCategory>('admin/content/categories', input, { waitOnRateLimit: true }),
  updateCategory: (id: string, patch: { name?: string; active?: boolean }) =>
    api.patch<ExploreCategory>(`admin/content/categories/${enc(id)}`, patch),
  /** The full order of one tab and scope, first to last. */
  orderCategories: (tab: Tab, scope: string, ids: string[]) =>
    api.put<{ items: ExploreCategory[] }>(
      'admin/content/categories/order',
      { tab, scope, ids },
      { waitOnRateLimit: true },
    ),
  /** Only an empty category (409 CATEGORY_NOT_EMPTY otherwise: switch it off instead). */
  deleteCategory: (id: string) => api.delete<void>(`admin/content/categories/${enc(id)}`),
  import: (items: ContentImportItem[], opts: { note?: string; dryRun?: boolean } = {}) =>
    api.post<ContentImportResult>(
      'admin/content/import',
      {
        items,
        ...(opts.note ? { note: opts.note } : {}),
        ...(opts.dryRun ? { dryRun: true } : {}),
      },
      { waitOnRateLimit: true },
    ),
};
