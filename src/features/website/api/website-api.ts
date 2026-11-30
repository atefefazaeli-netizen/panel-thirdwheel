import { api, normalizePage, type Paginated } from '@/lib/api';
import type {
  WebsiteAdmin,
  WebsiteContent,
  WebsiteDocument,
  WebsiteImage,
  WebsiteKey,
  WebsitePublished,
  WebsiteRefresh,
  WebsiteVersion,
} from './types';

// `expectedRev` is always the document's `rev` from the view the page loaded: a stale one is
// 409 WEBSITE_CONFLICT and nothing changes.
export const websiteApi = {
  get: () => api.get<WebsiteAdmin>('admin/website'),
  /** The whole document; the server checks it as a whole. */
  saveDraft: (key: WebsiteKey, content: WebsiteContent, expectedRev: number) =>
    api.put<WebsiteDocument>(`admin/website/${key}/draft`, { content, expectedRev }),
  discard: (key: WebsiteKey, expectedRev: number) =>
    api.post<WebsiteDocument>(`admin/website/${key}/discard`, { expectedRev }),
  publish: (key: WebsiteKey, expectedRev: number, note?: string) =>
    api.post<WebsitePublished>(`admin/website/${key}/publish`, { expectedRev, ...(note ? { note } : {}) }),
  versions: async (key: WebsiteKey, page = 1): Promise<Paginated<WebsiteVersion>> =>
    normalizePage(await api.get(`admin/website/${key}/versions`, { query: { page } })),
  version: (key: WebsiteKey, version: number) => api.get<WebsiteVersion>(`admin/website/${key}/versions/${version}`),
  revert: (key: WebsiteKey, version: number, expectedRev: number, note?: string) =>
    api.post<WebsitePublished>(`admin/website/${key}/revert`, { version, expectedRev, ...(note ? { note } : {}) }),
  refresh: () => api.post<WebsiteRefresh>('admin/website/refresh', {}),
  uploadImage: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return api.upload<WebsiteImage>('admin/website/media', form, { timeoutMs: 60_000 });
  },
  /** An uploaded image, published or not (the public address only works once it is published). */
  image: (file: string) => api.blob(`admin/website/media/${file}`),
};
