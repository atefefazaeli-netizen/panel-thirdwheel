import * as React from 'react';
import { useFormContext, useWatch } from 'react-hook-form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { metaLine, minutesOf } from '../lib/entry';
import { itemCount, type TemplateLimits } from '../lib/limits';
import type { EditorValues } from '../schemas/editor';

export const TIME_HELP =
  'How long it takes, as the card shows it: “15–20 min”, “Under 5 min”, “1 hr”. The meta line adds the count: “10 questions · 15–20 min”.';

/**
 * The item's time (owner, 2 Dec): saved as `catalog.duration`; the meta line becomes the count and
 * the time ("10 questions · 15–20 min") and `catalog.minutes` the upper number. The meta line follows
 * the count as entries are added or removed. Opening an item changes nothing until the time or the
 * count changes, so an older hand-written meta line stays as it is.
 */
export function MetaTimeField({
  template,
  required = false,
  className,
}: {
  template: TemplateLimits | null;
  required?: boolean;
  className?: string;
}) {
  const { control, setValue } = useFormContext<EditorValues>();
  const duration = useWatch({ control, name: 'catalog.duration' }) ?? '';
  const meta = useWatch({ control, name: 'catalog.meta' }) ?? '';
  const raw = useWatch({ control, name: 'raw' });
  const count = React.useMemo(() => (template ? itemCount(template, { body: raw }) : null), [template, raw]);
  const n = count?.n ?? null;
  const seen = React.useRef<{ n: number | null; duration: string } | null>(null);

  React.useEffect(() => {
    const before = seen.current;
    seen.current = { n, duration };
    if (!before || (before.n === n && before.duration === duration)) return;
    const opts = { shouldDirty: true, shouldValidate: true } as const;
    const next = metaLine(count, duration);
    if (next && next !== meta) setValue('catalog.meta', next, opts);
    const m = minutesOf(duration);
    if (m) setValue('catalog.minutes', Math.min(m, 10080), opts);
  }, [n, duration, count, meta, setValue]);

  const preview = metaLine(count, duration);
  return (
    <div className={className}>
      <div className="flex flex-col gap-1">
        <Label htmlFor="catalog-time">Time it takes{required && <span className="text-destructive"> *</span>}</Label>
        <Input
          id="catalog-time"
          className="w-48"
          value={duration}
          placeholder="15–20 min"
          aria-describedby="catalog-time-help"
          onChange={(e) => setValue('catalog.duration', e.target.value, { shouldDirty: true, shouldValidate: true })}
        />
        <p id="catalog-time-help" className="text-xs text-muted-foreground">
          {TIME_HELP}
        </p>
        <p className="text-xs" aria-live="polite">
          Meta line: <span className="font-medium">{preview || meta || 'Not set'}</span>
        </p>
      </div>
    </div>
  );
}
