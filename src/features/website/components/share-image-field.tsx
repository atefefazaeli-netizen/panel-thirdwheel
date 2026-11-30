import { ImageIcon, Trash2Icon, UploadIcon } from 'lucide-react';
import * as React from 'react';
import type { Control, FieldPath, FieldValues } from 'react-hook-form';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { FormDescription, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { errorMessage } from '@/lib/api';
import { useUploadWebsiteImage, useWebsiteImage } from '../api/queries';
import type { WebsiteLimits } from '../api/types';

const UPLOADED = /\/website\/media\/([a-f0-9]{32}\.(?:png|jpg|webp))$/;
const megabytes = (bytes: number) => `${Math.round(bytes / 1024 / 1024)} MB`;

function Thumbnail({ value }: { value: string }) {
  const file = UPLOADED.exec(value)?.[1] ?? null;
  const image = useWebsiteImage(file);
  if (!value) {
    return (
      <div className="flex h-28 w-52 flex-col items-center justify-center gap-1 rounded-md border border-dashed text-xs text-muted-foreground">
        <ImageIcon className="size-5" aria-hidden />
        The site’s default image
      </div>
    );
  }
  if (!file) return <p className="text-sm text-muted-foreground">A file on the site: {value}</p>;
  if (image.error) return <p className="text-sm text-destructive">{errorMessage(image.error)}</p>;
  return image.data ? (
    <img src={image.data} alt="The share image" className="h-28 w-auto max-w-full rounded-md border object-contain" />
  ) : (
    <div className="h-28 w-52 animate-pulse rounded-md bg-muted" />
  );
}

/**
 * The picture shown when a page's link is shared. Uploads go to the API, which checks the file by
 * its content and removes metadata; the address only works publicly after a publish.
 */
export function ShareImageField<T extends FieldValues, N extends FieldPath<T>>({
  control,
  name,
  limits,
  disabled,
}: {
  control: Control<T>;
  name: N;
  limits: WebsiteLimits;
  disabled?: boolean;
}) {
  const upload = useUploadWebsiteImage();
  const input = React.useRef<HTMLInputElement>(null);
  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => {
        const value = (field.value as string | undefined) ?? '';
        const onFile = async (file: File | undefined) => {
          if (input.current) input.current.value = '';
          if (!file) return;
          if (!limits.imageTypes.includes(file.type)) return void toast.error('Choose a PNG, JPEG or WebP image.');
          if (file.size > limits.imageMaxBytes)
            return void toast.error(`That image is over ${megabytes(limits.imageMaxBytes)}.`);
          try {
            const image = await upload.mutateAsync(file);
            field.onChange(image.url);
            toast.success(
              `Image uploaded (${image.width} × ${image.height}). It appears on the website after you save and publish.`,
            );
          } catch (e) {
            toast.error(errorMessage(e));
          }
        };
        return (
          <FormItem>
            <FormLabel>Share image</FormLabel>
            <Thumbnail value={value} />
            <div className="flex flex-wrap gap-2">
              <input
                ref={input}
                type="file"
                accept={limits.imageTypes.join(',')}
                className="sr-only"
                tabIndex={-1}
                aria-label="Choose a share image"
                onChange={(e) => void onFile(e.target.files?.[0])}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={disabled || upload.isPending}
                onClick={() => input.current?.click()}
              >
                <UploadIcon /> {upload.isPending ? 'Uploading…' : 'Upload an image'}
              </Button>
              {value && (
                <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => field.onChange('')}>
                  <Trash2Icon /> Use the default image
                </Button>
              )}
            </div>
            <FormDescription>
              Shown when the link is shared in messages and on social apps. PNG, JPEG or WebP, up to{' '}
              {megabytes(limits.imageMaxBytes)}, at least {limits.imageMinWidth} × {limits.imageMinHeight}. 1200 × 630
              looks best.
            </FormDescription>
            <FormMessage />
          </FormItem>
        );
      }}
    />
  );
}
