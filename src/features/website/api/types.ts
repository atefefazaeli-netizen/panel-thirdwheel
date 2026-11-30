// Website content (docs/API_CONTRACT.md › Website; the backend's WEBSITE_API.md wins).

export const WEBSITE_KEYS = [
  'settings',
  'home',
  'terms',
  'privacy',
  'cookies',
  'crisis',
  'support',
  'delete-account',
] as const;
export type WebsiteKey = (typeof WEBSITE_KEYS)[number];
export const isWebsiteKey = (v: unknown): v is WebsiteKey => (WEBSITE_KEYS as readonly unknown[]).includes(v);

export type WebsiteContent = Record<string, unknown>;

export interface WebsiteDocument {
  key: WebsiteKey;
  label: string;
  /** The page it is shown on. */
  path: string;
  /** Sent back as `expectedRev` with every write. */
  rev: number;
  draft: WebsiteContent;
  published: WebsiteContent;
  /** 0 = the content the site launched with. */
  publishedVersion: number;
  /** Top-level fields where the draft differs from what is published. Empty = nothing to publish. */
  changed: string[];
  /** Text nobody has decided yet (placeholders still open in the draft). */
  placeholders: string[];
  updatedAt: string | null;
  updatedByName: string | null;
  publishedAt: string | null;
  publishedByName: string | null;
}

export interface WebsiteLimits {
  noteMax: number;
  seoTitleMax: number;
  seoDescriptionMax: number;
  sectionBodyMax: number;
  sectionsMax: number;
  imageMaxBytes: number;
  imageTypes: string[];
  imageMinWidth: number;
  imageMinHeight: number;
}

export interface WebsiteAdmin {
  documents: WebsiteDocument[];
  /** Where the website is served; '' when the server has no address for it. */
  siteUrl: string;
  limits: WebsiteLimits;
  refreshConfigured: boolean;
}

export interface WebsiteVersion {
  key: WebsiteKey;
  version: number;
  kind: 'publish' | 'revert';
  note: string | null;
  revertedFrom: number | null;
  publishedByName: string | null;
  publishedAt: string;
  content?: WebsiteContent;
}

/** Whether the website was told to refresh after a publish. */
export interface WebsiteRefresh {
  configured: boolean;
  ok: boolean;
  status: number | null;
  error: string | null;
}

export interface WebsitePublished {
  document: WebsiteDocument;
  refresh: WebsiteRefresh;
}

export interface WebsiteImage {
  id: string;
  url: string;
  contentType: string;
  size: number;
  width: number;
  height: number;
}
