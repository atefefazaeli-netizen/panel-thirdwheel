// Content images (owner, 1 Dec): the item's picture on its Explore card and detail page, uploaded in
// the panel (docs/CONTENT_ENTRY_SERVER_NEEDS.md › 15).

export const CONTENT_IMAGE = {
  types: ['image/png', 'image/jpeg', 'image/webp'],
  maxBytes: 5 * 1024 * 1024,
} as const;

const UPLOADED = /(?:^|\/)content\/media\/([a-f0-9]{32}\.(?:png|jpg|webp))$/;

/** The uploaded file name ("<id>.png") in a saved path (`content/media/<id>.png`) or an address, or null. */
export const uploadedFile = (url: string | null | undefined) => (url ? (UPLOADED.exec(url)?.[1] ?? null) : null);

/** What `catalog.photo` saves: the upload's `path` (`content/media/<id>.<ext>`), never the full address. */
export const photoPath = (image: { path?: string; url?: string }): string => {
  if (image.path) return image.path;
  const file = uploadedFile(image.url);
  return file ? `content/media/${file}` : '';
};
