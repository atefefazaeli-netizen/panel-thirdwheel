import { useFormContext, useFormState, useWatch, type FieldError } from 'react-hook-form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { HOW_IT_WORKS, HOW_IT_WORKS_HELP, type EditorValues } from '../schemas/editor';

/**
 * How it works on every item (owner, 2 Dec; owner D10, 9 Dec: this is the item's own "How to play",
 * so a game whose template steps don't match it gets its own lines here): up to 3 short steps, one line each, saved as
 * `catalog.howItWorks`. The app shows them as the detail page's 3 lines; empty lines are left out.
 */
export function HowItWorksField({ className }: { className?: string }) {
  const { control, setValue } = useFormContext<EditorValues>();
  const lines = useWatch({ control, name: 'catalog.howItWorks' }) ?? [];
  const { errors } = useFormState({ control, name: 'catalog.howItWorks' });
  const err = errors.catalog?.howItWorks as (FieldError & Record<number, FieldError | undefined>) | undefined;
  const set = (i: number, v: string) => {
    const next = Array.from({ length: HOW_IT_WORKS.lines }, (_, k) => (k === i ? v : (lines[k] ?? '')));
    while (next.length && !next[next.length - 1]!.trim()) next.pop();
    setValue('catalog.howItWorks', next, { shouldDirty: true, shouldValidate: true });
  };
  return (
    <fieldset className={cn('flex flex-col gap-2', className)} aria-describedby="how-it-works-help">
      <legend className="text-sm font-medium">How to play (How it works)</legend>
      <p id="how-it-works-help" className="text-xs text-muted-foreground">
        {HOW_IT_WORKS_HELP}
      </p>
      {Array.from({ length: HOW_IT_WORKS.lines }, (_, i) => {
        const id = `how-it-works-${i}`;
        const message = err?.[i]?.message;
        return (
          <div key={i} className="flex flex-col gap-1">
            <Label htmlFor={id} className="text-xs font-normal text-muted-foreground">
              How it works, step {i + 1}
            </Label>
            <Input
              id={id}
              value={lines[i] ?? ''}
              maxLength={HOW_IT_WORKS.line + 20}
              aria-invalid={!!message}
              placeholder={i === 0 ? 'Each of you writes three short answers.' : undefined}
              onChange={(e) => set(i, e.target.value.replace(/[\r\n]+/g, ' '))}
            />
            <p className="text-xs text-muted-foreground">
              {(lines[i] ?? '').trim().length} / {HOW_IT_WORKS.line}
            </p>
            {message && <p className="text-xs text-destructive">{message}</p>}
          </div>
        );
      })}
      {err?.message && <p className="text-xs text-destructive">{err.message}</p>}
    </fieldset>
  );
}
