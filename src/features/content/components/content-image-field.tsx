import { ImageIcon, Trash2Icon, UploadIcon } from 'lucide-react';
import * as React from 'react';
import { useFormContext, useWatch } from 'react-hook-form';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { ApiError, errorMessage } from '@/lib/api';
import { useUploadContentImage } from '../api/queries';
import { useContentPhoto } from '../hooks/use-content-photo';
import { CONTENT_IMAGE, photoPath, uploadedFile } from '../lib/content-image';
import type { EditorValues } from '../schemas/editor';

function Thumbnail({ value }: { value: string }) {
  const photo = useContentPhoto(value);
  if (!value)
    return (
      <div className="flex h-28 w-40 flex-col items-center justify-center gap-1 rounded-md border border-dashed text-xs text-muted-foreground">
        <ImageIcon className="size-5" aria-hidden />
        No image yet
      </div>
    );
  if (!uploadedFile(value)) return <p className="text-sm text-muted-foreground">An image from the app: {value}</p>;
  return photo ? (
    <img src={photo} alt="The item’s image" className="h-28 w-auto max-w-full rounded-md border object-contain" />
  ) : (
    <div className="h-28 w-40 animate-pulse rounded-md bg-muted" />
  );
}

/**
 * The item's picture, on its Explore card and detail page. Uploads go to the API, which checks the
 * file by its bytes and removes metadata; it reaches the app with the item, after approval.
 */
export function ContentImageField({ disabled }: { disabled?: boolean }) {
  const { control, setValue } = useFormContext<EditorValues>();
  const value = useWatch({ control, name: 'catalog.photo' }) ?? '';
  const upload = useUploadContentImage();
  const input = React.useRef<HTMLInputElement>(null);
  const [problem, setProblem] = React.useState<string | null>(null);
  const set = (v: string) => setValue('catalog.photo', v, { shouldDirty: true, shouldValidate: true });
  const onFile = async (file: File | undefined) => {
    if (input.current) input.current.value = '';
    setProblem(null);
    if (!file) return;
    if (!(CONTENT_IMAGE.types as readonly string[]).includes(file.type))
      return setProblem('Choose a PNG, JPEG or WebP image.');
    if (file.size > CONTENT_IMAGE.maxBytes) return setProblem('That image is over 5 MB.');
    try {
      const image = await upload.mutateAsync(file);
      const path = photoPath(image);
      if (!path) return setProblem('The server didn’t return the image’s address. Try again.');
      set(path);
      toast.success(
        `Image uploaded (${image.width} × ${image.height}). It reaches the app with the item, after approval.`,
      );
    } catch (e) {
      setProblem(
        e instanceof ApiError && e.status === 404
          ? 'Image upload isn’t on this server yet: it needs the server update. The item can be saved without one.'
          : errorMessage(e),
      );
    }
  };
  return (
    <div className="flex flex-col gap-2 rounded-lg border p-3">
      <Label>Image</Label>
      <Thumbnail value={value} />
      <div className="flex flex-wrap gap-2">
        <input
          ref={input}
          type="file"
          accept={CONTENT_IMAGE.types.join(',')}
          className="sr-only"
          tabIndex={-1}
          aria-label="Choose an image"
          onChange={(e) => void onFile(e.target.files?.[0])}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || upload.isPending}
          onClick={() => input.current?.click()}
        >
          <UploadIcon /> {upload.isPending ? 'Uploading…' : value ? 'Replace the image' : 'Upload an image'}
        </Button>
        {value && (
          <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => set('')}>
            <Trash2Icon /> Remove the image
          </Button>
        )}
      </div>
      {problem && (
        <p className="text-xs text-destructive" role="alert">
          {problem}
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        Shown on the item’s Explore card and detail page. Cut-out zine style: no stock photos of people, no text in the
        image; Spicy art is a transparent cut-out. PNG, JPEG or WebP, up to 5 MB. The card is 1.4 : 1 (for example 1400
        × 1000).
      </p>
    </div>
  );
}
