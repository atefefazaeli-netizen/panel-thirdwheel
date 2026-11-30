import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/lib/api';
import type { WebsiteAdmin, WebsiteContent, WebsiteDocument, WebsiteKey, WebsitePublished } from './types';
import { websiteApi } from './website-api';

export const websiteKeys = {
  all: ['website'] as const,
  current: () => [...websiteKeys.all, 'current'] as const,
  versions: (key: WebsiteKey, page: number) => [...websiteKeys.all, 'versions', key, page] as const,
  version: (key: WebsiteKey, version: number) => [...websiteKeys.all, 'version', key, version] as const,
  image: (file: string) => [...websiteKeys.all, 'image', file] as const,
};

export const useWebsite = () => useQuery({ queryKey: websiteKeys.current(), queryFn: websiteApi.get });

export const useWebsiteVersions = (key: WebsiteKey, page: number) =>
  useQuery({
    queryKey: websiteKeys.versions(key, page),
    queryFn: () => websiteApi.versions(key, page),
    placeholderData: keepPreviousData,
  });

export const useWebsiteVersion = (key: WebsiteKey, version: number | null) =>
  useQuery({
    queryKey: websiteKeys.version(key, version ?? -1),
    queryFn: () => websiteApi.version(key, version ?? 0),
    enabled: version !== null,
    staleTime: Infinity, // a published version never changes
  });

const toDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the image'));
    reader.readAsDataURL(blob);
  });

/** An uploaded image as a data URL, read with the staff session (it may not be published yet). */
export const useWebsiteImage = (file: string | null) =>
  useQuery({
    queryKey: websiteKeys.image(file ?? ''),
    queryFn: async () => toDataUrl(await websiteApi.image(file ?? '')),
    enabled: !!file,
    staleTime: Infinity,
  });

export const isWebsiteConflict = (e: unknown) => e instanceof ApiError && e.code === 'WEBSITE_CONFLICT';

function useDocumentWrite<V, R>(fn: (v: V) => Promise<R>, pick: (r: R) => WebsiteDocument, reloadOnError: boolean) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    meta: { silent: true },
    onSuccess: (result) => {
      const doc = pick(result);
      // The answer replaces the cached document; the other documents stay as they are.
      qc.setQueryData<WebsiteAdmin>(websiteKeys.current(), (view) =>
        view ? { ...view, documents: view.documents.map((d) => (d.key === doc.key ? doc : d)) } : view,
      );
      // Settings feed every page's placeholders, so the whole view is read again in the background.
      void qc.invalidateQueries({ queryKey: websiteKeys.current() });
      void qc.invalidateQueries({ queryKey: [...websiteKeys.all, 'versions', doc.key] });
    },
    onError: () => {
      if (reloadOnError) void qc.invalidateQueries({ queryKey: websiteKeys.all });
    },
  });
}

// A conflict on a draft save does not reload by itself, so the person's edits stay on screen
// until they choose "Load the latest". Publish, discard and revert have no local edits.
export const useSaveWebsiteDraft = () =>
  useDocumentWrite(
    (v: { key: WebsiteKey; content: WebsiteContent; expectedRev: number }) =>
      websiteApi.saveDraft(v.key, v.content, v.expectedRev),
    (d) => d,
    false,
  );

export const useDiscardWebsiteDraft = () =>
  useDocumentWrite(
    (v: { key: WebsiteKey; expectedRev: number }) => websiteApi.discard(v.key, v.expectedRev),
    (d) => d,
    true,
  );

export const usePublishWebsite = () =>
  useDocumentWrite(
    (v: { key: WebsiteKey; expectedRev: number; note?: string }) => websiteApi.publish(v.key, v.expectedRev, v.note),
    (r: WebsitePublished) => r.document,
    true,
  );

export const useRevertWebsite = () =>
  useDocumentWrite(
    (v: { key: WebsiteKey; version: number; expectedRev: number; note?: string }) =>
      websiteApi.revert(v.key, v.version, v.expectedRev, v.note),
    (r: WebsitePublished) => r.document,
    true,
  );

export const useRefreshWebsite = () => useMutation({ mutationFn: websiteApi.refresh, meta: { silent: true } });

export const useUploadWebsiteImage = () => useMutation({ mutationFn: websiteApi.uploadImage, meta: { silent: true } });
