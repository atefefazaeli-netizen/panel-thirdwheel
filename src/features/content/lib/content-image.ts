// Content images (owner, 1 Dec): the item's picture on its Explore card and detail page, uploaded in
// the panel (docs/CONTENT_ENTRY_SERVER_NEEDS.md › 15).

export const CONTENT_IMAGE = {
  types: ['image/png', 'image/jpeg', 'image/webp'],
  maxBytes: 5 * 1024 * 1024,
} as const;

const UPLOADED = /\/content\/media\/([a-f0-9]{32}\.(?:png|jpg|webp))$/;

/** The uploaded file name in an image address ("<id>.png"), or null. */
export const uploadedFile = (url: string | null | undefined) => (url ? (UPLOADED.exec(url)?.[1] ?? null) : null);
