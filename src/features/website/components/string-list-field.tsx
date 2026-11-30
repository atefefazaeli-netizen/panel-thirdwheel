import { PlusIcon, Trash2Icon } from 'lucide-react';
import type { Control, FieldPath, FieldValues } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { FormDescription, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';

/** A short ordered list of one-line texts (price chips, closing lines). */
export function StringListField<T extends FieldValues, N extends FieldPath<T>>({
  control,
  name,
  label,
  itemLabel,
  description,
  max,
  maxLength,
  disabled,
}: {
  control: Control<T>;
  name: N;
  label: string;
  /** Accessible name of one row, e.g. "Chip". */
  itemLabel: string;
  description?: string;
  max: number;
  maxLength: number;
  disabled?: boolean;
}) {
  return (
    <FormField
      control={control}
      name={name}
      render={({ field, fieldState }) => {
        const items = (field.value as string[] | undefined) ?? [];
        const errors = (fieldState.error as unknown as ({ message?: string } | undefined)[] | undefined) ?? [];
        return (
          <FormItem>
            <FormLabel>{label}</FormLabel>
            <div className="flex flex-col gap-2">
              {items.map((item, i) => (
                <div key={i} className="flex flex-col gap-1">
                  <div className="flex gap-2">
                    <Input
                      value={item}
                      maxLength={maxLength}
                      disabled={disabled}
                      aria-label={`${itemLabel} ${i + 1}`}
                      aria-invalid={!!errors[i]}
                      onChange={(e) => field.onChange(items.map((x, k) => (k === i ? e.target.value : x)))}
                      onBlur={field.onBlur}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={disabled}
                      aria-label={`Remove ${itemLabel.toLowerCase()} ${i + 1}`}
                      onClick={() => field.onChange(items.filter((_, k) => k !== i))}
                    >
                      <Trash2Icon />
                    </Button>
                  </div>
                  {errors[i]?.message && <p className="text-sm text-destructive">{errors[i]?.message}</p>}
                </div>
              ))}
            </div>
            {items.length < max && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="self-start"
                disabled={disabled}
                onClick={() => field.onChange([...items, ''])}
              >
                <PlusIcon /> Add
              </Button>
            )}
            {description && <FormDescription>{description}</FormDescription>}
            {!Array.isArray(fieldState.error) && <FormMessage />}
          </FormItem>
        );
      }}
    />
  );
}
