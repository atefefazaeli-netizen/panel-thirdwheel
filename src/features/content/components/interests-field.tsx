import { useFormContext, useWatch } from 'react-hook-form';
import { ApiError } from '@/lib/api';
import { useContentInterests } from '../api/queries';
import { interestValues } from '../lib/interests';
import { extras, toggle } from '../lib/meal-options';
import type { EditorValues } from '../schemas/editor';
import { Chip } from './entry-steps';

const HELP =
  'Optional. The same interests couples pick in the app. Tick single interests, or a whole group when any interest in it fits. Who can see the item, the couple’s filters and their preferences still come first.';

/**
 * catalog.interests on any item (owner, 2 Dec): the app's onboarding interests, several at once, or a
 * whole group. The list comes from the server (GET admin/content/interests), never a panel copy.
 * Items without interests are unchanged; saved values the list doesn't have stay visible to remove.
 */
export function InterestsField() {
  const { control, setValue } = useFormContext<EditorValues>();
  const saved = useWatch({ control, name: 'catalog.interests' }) ?? [];
  const list = useContentInterests();
  const set = (v: string) =>
    setValue('catalog.interests', toggle(saved, v), { shouldDirty: true, shouldValidate: true });
  const missing = list.isError && list.error instanceof ApiError && list.error.status === 404;
  const other = list.data ? extras(saved, interestValues(list.data)) : saved;
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-sm font-medium">Interests it suits</legend>
      <p className="text-xs text-muted-foreground">{HELP}</p>
      {list.isPending && <p className="text-xs text-muted-foreground">Loading the app’s interests…</p>}
      {list.isError && (
        <p className="text-xs text-muted-foreground" role="status">
          {missing
            ? 'Interests need the server update. Anything already saved is kept.'
            : 'The app’s interests didn’t load. Anything already saved is kept.'}
        </p>
      )}
      {list.data?.groups.map((g, i) => {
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
        <div role="group" aria-label="Saved interests not in the app’s list" className="flex flex-wrap gap-1.5">
          {other.map((x) => (
            <Chip key={x} on onClick={() => set(x)} label={`${x} (not in the app’s list, tap to remove)`}>
              {x}
            </Chip>
          ))}
        </div>
      )}
    </fieldset>
  );
}
