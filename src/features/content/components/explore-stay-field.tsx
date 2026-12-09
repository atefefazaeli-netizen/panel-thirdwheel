import { useFormContext, useWatch } from 'react-hook-form';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { exploreStayDefault, type EditorValues } from '../schemas/editor';

/**
 * Owner D11 (9 Dec): "Always show in Explore" (checked: it stays in Explore after Add to Plans and
 * once played, e.g. Rock Paper Scissors) or "Move to Past Plans after done" (unchecked: it leaves
 * Explore when added to Plans or finished, and lives in Plans and Past plans). Saved as
 * `catalog.explore`; until someone ticks or unticks it, the item keeps the default for its type.
 */
export function ExploreStayField({
  pillar,
  kind,
  className,
}: {
  pillar?: 'quiz' | 'play' | 'do';
  kind: string;
  className?: string;
}) {
  const { control, setValue } = useFormContext<EditorValues>();
  const value = useWatch({ control, name: 'catalog.explore' });
  const base = useWatch({ control, name: 'base' });
  const recipe = useWatch({ control, name: 'recipe' });
  const baseCatalog = (base?.catalog ?? {}) as Record<string, unknown>;
  const fallback = exploreStayDefault({ pillar, kind, screen: baseCatalog.screen, deckType: recipe?.deckType });
  const effective = value ?? fallback;
  const id = 'catalog-explore';
  return (
    <div className={cn('flex flex-col gap-1 rounded-lg border p-3', className)}>
      <div className="flex items-center gap-2">
        <Checkbox
          id={id}
          checked={effective === 'always'}
          onCheckedChange={(c) =>
            setValue('catalog.explore', c === true ? 'always' : 'untilDone', { shouldDirty: true, shouldValidate: true })
          }
        />
        <Label htmlFor={id}>Always show in Explore</Label>
      </div>
      <p className="text-xs text-muted-foreground">
        {effective === 'always'
          ? 'Stays in Explore after Add to Plans and after you two play it.'
          : 'Move to Past Plans after done: it leaves Explore once added to Plans or finished, and opens from Plans and Past plans.'}
        {value == null ? ` Default for this type (${fallback === 'always' ? 'always show' : 'move to Past Plans'}).` : ''}
      </p>
    </div>
  );
}
