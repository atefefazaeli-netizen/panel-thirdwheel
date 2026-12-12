import { keepPreviousData, useMutation, useQuery, useQueryClient, useQueries } from '@tanstack/react-query';
import { toDataUrl } from '@/features/support/api/queries';
import { contentApi } from './content-api';
import { ApiError } from '@/lib/api/errors';
import { withoutDroppedAdvice } from '../lib/limits';
import { RECIPE_QUERY } from '../lib/recipe-order';
import type { ExploreCategory } from '../lib/categories';
import type { Tab } from '../lib/entry';
import type {
  ContentImportItem,
  ContentItem,
  ContentListQuery,
  ContentSnapshot,
  ContentSummary,
  CreateContentInput,
} from './types';

/** Query keys for the content feature. Invalidate `all` after any write. */
export const contentKeys = {
  all: ['content'] as const,
  lists: () => [...contentKeys.all, 'list'] as const,
  list: (q: ContentListQuery) => [...contentKeys.lists(), q] as const,
  facets: () => [...contentKeys.all, 'facets'] as const,
  limits: () => [...contentKeys.all, 'limits'] as const,
  limitReport: () => [...contentKeys.all, 'limits', 'report'] as const,
  item: (id: string) => [...contentKeys.all, 'item', id] as const,
  versions: (id: string) => [...contentKeys.item(id), 'versions'] as const,
  version: (id: string, v: number) => [...contentKeys.item(id), 'versions', v] as const,
  changes: (id: string, page: number) => [...contentKeys.item(id), 'changes', page] as const,
  categories: () => [...contentKeys.all, 'categories'] as const,
};

export const useContentList = (q: ContentListQuery) =>
  useQuery({ queryKey: contentKeys.list(q), queryFn: () => contentApi.list(q), placeholderData: keepPreviousData });

/** Every Cook together recipe (all pages), for the Recipe order view. */
export const useRecipeList = (enabled: boolean) =>
  useQuery({
    queryKey: contentKeys.list({ ...RECIPE_QUERY, limit: 100, page: 0 }),
    enabled,
    queryFn: async () => {
      const rows: ContentSummary[] = [];
      for (let page = 1; ; page++) {
        const res = await contentApi.list({ ...RECIPE_QUERY, page, limit: 100 });
        rows.push(...res.items);
        if (page >= res.meta.totalPages || page >= 20) break;
      }
      // An older server ignores `sub`: keep what is a recipe when rows say so.
      return rows.filter((r) => r.sub === undefined || r.sub === RECIPE_QUERY.sub);
    },
  });

/**
 * Existing items by code (owner, 2 Dec: re-importing "WAR-Q01" updates that item, whatever its id).
 * The list search matches codes; only an exact code counts. Answers `code → id`.
 */
export const useCodeMatches = (codes: readonly string[]) =>
  useQuery({
    queryKey: [...contentKeys.all, 'code-matches', [...codes].sort()] as const,
    enabled: codes.length > 0,
    staleTime: 0,
    queryFn: async () => {
      // The whole list, 100 a page, matched here: a few reads for a 195-item file instead of one per
      // code, which the server's rate limit (120 a minute) would slow to minutes.
      const want = new Set(codes);
      const out: Record<string, string> = {};
      for (let page = 1; ; page++) {
        const res = await contentApi.list({ limit: 100, page }, { waitOnRateLimit: true });
        for (const r of res.items) if (r.code && want.has(r.code)) out[r.code] = r.id;
        if (page >= res.meta.totalPages || res.items.length === 0 || Object.keys(out).length === want.size) break;
      }
      return out;
    },
  });

/**
 * The app's onboarding interests, from the server (owner, 2 Dec: one list, never copied here).
 * A server without the route answers 404: the field then says it needs the server update.
 */
export const useContentInterests = () =>
  useQuery({
    queryKey: [...contentKeys.all, 'interests'] as const,
    queryFn: contentApi.interests,
    staleTime: Infinity,
    gcTime: Infinity,
    retry: (n, e) => !(e instanceof ApiError && e.status === 404) && n < 2,
  });

export const useContentFacets = () =>
  useQuery({ queryKey: contentKeys.facets(), queryFn: contentApi.facets, staleTime: 5 * 60_000 });

/** GET admin/content/limits: static per release, so read once a session. */
export const useContentLimits = () =>
  useQuery({
    queryKey: contentKeys.limits(),
    queryFn: contentApi.limits,
    select: withoutDroppedAdvice,
    staleTime: Infinity,
    gcTime: Infinity,
  });

/** GET admin/content/limits/report: live content that breaks its template. */
export const useLimitReport = () => useQuery({ queryKey: contentKeys.limitReport(), queryFn: contentApi.limitReport });

/**
 * Details for several items at once (the review queue needs each draft's provenance, which list
 * rows don't carry). Keep these separate from the selected item's query so selecting a row is not
 * delayed behind the queue's background requests.
 */
let nextReviewRequest = 0;
async function pacedReviewItem(id: string, signal: AbortSignal) {
  const now = Date.now();
  const slot = Math.max(now, nextReviewRequest);
  nextReviewRequest = slot + (import.meta.env.MODE === 'test' ? 0 : 1000);
  if (slot > now) await new Promise<void>((resolve) => setTimeout(resolve, slot - now));
  if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
  return contentApi.get(id);
}

export const useContentItems = (ids: readonly string[], enabled = true) =>
  useQueries({
    queries: ids.map((id) => ({
      queryKey: [...contentKeys.item(id), 'review-source'] as const,
      queryFn: ({ signal }: { signal: AbortSignal }) => pacedReviewItem(id, signal),
      enabled,
      staleTime: 5 * 60_000,
      retry: (count: number, error: Error) => error instanceof ApiError && error.status === 429 && count < 2,
      retryDelay: (_attempt: number, error: Error) => {
        if (!(error instanceof ApiError)) return 1000;
        const at = typeof error.retryAt === 'number' ? error.retryAt : Date.parse(error.retryAt ?? '');
        return Number.isFinite(at) ? Math.max(1000, at - Date.now()) : 60_000;
      },
    })),
  });

export const useContentItem = (id: string) =>
  useQuery({ queryKey: contentKeys.item(id), queryFn: () => contentApi.get(id) });

export const useContentVersions = (id: string) =>
  useQuery({ queryKey: contentKeys.versions(id), queryFn: () => contentApi.versions(id) });

export const useContentVersion = (id: string, version: number | null) =>
  useQuery({
    queryKey: contentKeys.version(id, version ?? 0),
    queryFn: () => contentApi.version(id, version!),
    enabled: version != null,
  });

export const useContentChanges = (id: string, page: number) =>
  useQuery({
    queryKey: contentKeys.changes(id, page),
    queryFn: () => contentApi.changes(id, page),
    placeholderData: keepPreviousData,
  });

/** Every write returns the item: put it in the cache and refresh lists and history. */
function useItemWrite<V>(fn: (v: V) => Promise<ContentItem>, opts: { silent?: boolean } = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    meta: { silent: opts.silent },
    onSuccess: (item) => {
      qc.setQueryData(contentKeys.item(item.id), item);
      void qc.invalidateQueries({ queryKey: contentKeys.lists() });
      void qc.invalidateQueries({ queryKey: contentKeys.limitReport() });
      void qc.invalidateQueries({ queryKey: contentKeys.versions(item.id) });
      void qc.invalidateQueries({ queryKey: [...contentKeys.item(item.id), 'changes'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export const useUploadContentImage = () => useMutation({ mutationFn: contentApi.uploadImage, meta: { silent: true } });
export const useContentImage = (file: string | null) =>
  useQuery({
    queryKey: [...contentKeys.all, 'image', file ?? ''],
    queryFn: async () => toDataUrl(await contentApi.image(file ?? '')),
    enabled: !!file,
    staleTime: Infinity,
  });

export const useCreateContent = () =>
  useItemWrite((input: CreateContentInput) => contentApi.create(input), { silent: true });
// Writes carry the `rev` the screen last read; a 409 CONTENT_CONFLICT is shown inline (silent).
export const useSaveDraft = (id: string) =>
  useItemWrite((v: { snapshot: ContentSnapshot; rev: number }) => contentApi.saveDraft(id, v.snapshot, v.rev), {
    silent: true,
  });
export const useDiscardDraft = (id: string) =>
  useItemWrite((v: { rev: number }) => contentApi.discardDraft(id, v.rev), { silent: true });
export const useSubmitContent = (id: string) =>
  useItemWrite((v: { rev: number; note?: string }) => contentApi.submit(id, v.rev, v.note), { silent: true });
export const useApproveContent = (id: string) =>
  useItemWrite(
    (v: { rev: number; note?: string; acknowledgeHeld?: boolean }) =>
      contentApi.approve(id, v.rev, { note: v.note, acknowledgeHeld: v.acknowledgeHeld }),
    { silent: true },
  );
/** QC 24 B6: save (with a snapshot), submit and approve in one call. */
export const usePublishContent = (id: string) =>
  useItemWrite(
    (v: { rev: number; snapshot?: ContentSnapshot; note?: string }) =>
      contentApi.publish(id, v.rev, { snapshot: v.snapshot, note: v.note }),
    { silent: true },
  );
export const useRequestChanges = (id: string) =>
  useItemWrite((v: { rev: number; note: string }) => contentApi.requestChanges(id, v.rev, v.note), { silent: true });
export const useUnpublishContent = (id: string) =>
  useItemWrite((v: { rev: number }) => contentApi.unpublish(id, v.rev), { silent: true });
export const useRestoreContent = (id: string) =>
  useItemWrite((v: { rev: number }) => contentApi.restore(id, v.rev), { silent: true });
export const useRollbackContent = (id: string) =>
  useItemWrite(
    (v: { version: number; rev: number; note?: string }) => contentApi.rollback(id, v.version, v.rev, v.note),
    { silent: true },
  );

/** Deletes one item: it leaves the item cache and every list. */
export function useDeleteContent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: string; rev: number }) => contentApi.remove(v.id, v.rev),
    meta: { silent: true },
    onSuccess: (_r, v) => {
      // An open item page leaves first (it removes the item itself), so it never refetches a 404.
      const open = qc.getQueryCache().find({ queryKey: contentKeys.item(v.id), exact: true });
      if (!open?.getObserversCount()) qc.removeQueries({ queryKey: contentKeys.item(v.id) });
      void qc.invalidateQueries({ queryKey: contentKeys.lists() });
      void qc.invalidateQueries({ queryKey: contentKeys.limitReport() });
      void qc.invalidateQueries({ queryKey: contentKeys.categories() });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useImportContent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { items: ContentImportItem[]; note?: string }) => contentApi.import(v.items, { note: v.note }),
    onSuccess: () => qc.invalidateQueries({ queryKey: contentKeys.all }),
  });
}

/** Import dry run: the server checks every item (validation, existing ids, held list) and writes nothing. */
export function useImportCheck() {
  return useMutation({
    mutationFn: (items: ContentImportItem[]) => contentApi.import(items, { dryRun: true }),
    meta: { silent: true },
  });
}

/**
 * Explore categories (owner, 7 Dec), every tab and scope, in order. A server without them answers 404:
 * the screens then say the categories wait for the server.
 */
export const useCategories = () =>
  useQuery({
    queryKey: contentKeys.categories(),
    queryFn: async () => (await contentApi.categories()).items,
    staleTime: 30_000,
    retry: (n, e) => !(e instanceof ApiError && e.status === 404) && n < 2,
  });

function useCategoryWrite<V, R>(fn: (v: V) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    meta: { silent: true },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: contentKeys.categories() });
      void qc.invalidateQueries({ queryKey: contentKeys.lists() });
    },
  });
}
export const useCreateCategory = () =>
  useCategoryWrite((v: { tab: Tab; scope: string; name: string }) => contentApi.createCategory(v));
export const useUpdateCategory = () =>
  useCategoryWrite((v: { id: string; name?: string; active?: boolean }) =>
    contentApi.updateCategory(v.id, {
      ...(v.name !== undefined ? { name: v.name } : {}),
      ...(v.active !== undefined ? { active: v.active } : {}),
    }),
  );
export const useOrderCategories = () =>
  useCategoryWrite((v: { tab: Tab; scope: string; ids: string[] }) =>
    contentApi.orderCategories(v.tab, v.scope, v.ids),
  );
export const useDeleteCategory = () => useCategoryWrite((id: string) => contentApi.deleteCategory(id));

export type { ExploreCategory };
