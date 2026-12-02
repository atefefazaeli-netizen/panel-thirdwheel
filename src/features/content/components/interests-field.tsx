import { useFormContext, useWatch } from 'react-hook-form';
import { extras, INTEREST_GROUPS, toggle } from '../lib/meal-options';
import type { EditorValues } from '../schemas/editor';
import { Chip } from './entry-steps';

export const INTERESTS_HELP =
  'The same interests couples pick in the app. Tick single interests, or a whole group when any interest in it fits. Couples who picked them see the item higher in Explore; who can see it, their filters and preferences still come first.';

/**
 * catalog.interests on any item (owner, 2 Dec): the app's onboarding interests (About you ›
 * Interests), several at once, or a whole group ("Creative"). Saved as the app spells them.
 */
export function InterestsField() {
  const { control, setValue } = useFormContext<EditorValues>();
  const saved = useWatch({ control, name: 'catalog.interests' }) ?? [];
  const set = (v: string) =>
    setValue('catalog.interests', toggle(saved, v), { shouldDirty: true, shouldValidate: true });
  const known = INTEREST_GROUPS.flatMap((g) => [g.name, ...g.items]);
  const other = extras(saved, known);
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-sm font-medium">Interests it suits</legend>
      <p className="text-xs text-muted-foreground">{INTERESTS_HELP}</p>
      {INTEREST_GROUPS.map((g, i) => {
        const picked = [g.name, ...g.items].filter((x) => saved.includes(x)).length;
        return (
          <details key={g.name} open={i === 0 || picked > 0}>
            <summary className="cursor-pointer text-xs font-medium text-muted-foreground">
              {g.name} ({picked} picked)
            </summary>
            <div role="group" aria-label={`Interests: ${g.name}`} className="mt-1.5 flex flex-wrap gap-1.5">
              <Chip on={saved.includes(g.name)} onClick={() => set(g.name)} label={`Any ${g.name}`}>
                Any {g.name}
              </Chip>
              {g.items.map((x) => (
                <Chip key={x} on={saved.includes(x)} onClick={() => set(x)}>
                  {x}
                </Chip>
              ))}
            </div>
          </details>
        );
      })}
      {other.length > 0 && (
        <div role="group" aria-label="Older interests" className="flex flex-wrap gap-1.5">
          {other.map((x) => (
            <Chip key={x} on onClick={() => set(x)} label={`${x} (not an app interest, tap to remove)`}>
              {x}
            </Chip>
          ))}
        </div>
      )}
    </fieldset>
  );
}
