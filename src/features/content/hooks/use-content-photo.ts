import { useContentImage } from '../api/queries';
import { uploadedFile } from '../lib/content-image';

/** The item's picture as a displayable address (a data URL for an upload), or null. */
export function useContentPhoto(url: string | null | undefined): string | null {
  const image = useContentImage(uploadedFile(url));
  return image.data ?? null;
}
