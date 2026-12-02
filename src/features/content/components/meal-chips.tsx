import { mealList } from '../hooks/use-meal-bank';
import { useFormContext } from 'react-hook-form';
import { ApiError } from '@/lib/api';
import { useContentInterests } from '../api/queries';
import { interestLabels } from '../lib/interests';
import { AVOID_OPTIONS, extras, tagOf, toggle } from '../lib/meal-options';
import type { EditorValues } from '../schemas/editor';
import { Chip } from './entry-steps';

type Change = (key: string, value: unknown) => void;

/** What the dish contains that couples avoid: the app's options, saved as the server's keys. */
export function AvoidChips({ value, onChange }: { value: unknown; onChange: Change }) {
  const saved = mealList(value);
  const other = extras(
    saved,
    AVOID_OPTIONS.map((o) => o.key),
  );
  const set = (key: string) => onChange('contains', toggle(saved, key));
  const group = (from: 'app' | 'typed') => AVOID_OPTIONS.filter((o) => o.from === from);
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-sm font-medium">Contains (things couples avoid)</legend>
      <p className="text-xs text-muted-foreground">
        Tick everything the dish has. A couple who avoids it never sees the dish. None ticked means you checked and it
        has none.
      </p>
      <div className="flex flex-col gap-1.5">
        <p className="text-xs font-medium text-muted-foreground">Things to avoid chips in the app</p>
        <div role="group" aria-label="Things to avoid chips in the app" className="flex flex-wrap gap-1.5">
          {group('app').map((o) => (
            <Chip key={o.key} on={saved.includes(o.key)} onClick={() => set(o.key)}>
              {o.label}
            </Chip>
          ))}
        </div>
        <p className="text-xs font-medium text-muted-foreground">Allergies and diets couples type in</p>
        <div role="group" aria-label="Allergies and diets couples type in" className="flex flex-wrap gap-1.5">
          {group('typed').map((o) => (
            <Chip key={o.key} on={saved.includes(o.key)} onClick={() => set(o.key)}>
              {o.label}
            </Chip>
          ))}
          {other.map((x) => (
            <Chip key={x} on onClick={() => set(x)} label={`${x} (older entry, tap to remove)`}>
              {x}
            </Chip>
          ))}
        </div>
      </div>
    </fieldset>
  );
}

/**
 * Interests the dish suits: the app's interests from the server (no panel copy). Saved lowercase in
 * body.mealBank.tags (dish suggestions) and, as the app spells them, in catalog.interests (Explore).
 */
export function InterestChips({ value, onChange }: { value: unknown; onChange: Change }) {
  const { setValue } = useFormContext<EditorValues>();
  const list = useContentInterests();
  const saved = mealList(value);
  const offered = (list.data?.groups ?? []).flatMap((g) => g.items.map(tagOf));
  const other = list.data ? extras(saved, offered) : saved;
  const set = (tag: string) => {
    const tags = toggle(saved, tag);
    onChange('tags', tags);
    if (list.data) setValue('catalog.interests', interestLabels(list.data, tags), { shouldDirty: true });
  };
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-sm font-medium">Interests it suits</legend>
      <p className="text-xs text-muted-foreground">
        The same chips couples pick in the app. The dish ranks higher for couples who picked them.
      </p>
      {list.isError && (
        <p className="text-xs text-muted-foreground" role="status">
          {list.error instanceof ApiError && list.error.status === 404
            ? 'Interests need the server update. Anything already saved is kept.'
            : 'The app’s interests didn’t load. Anything already saved is kept.'}
        </p>
      )}
      {list.data?.groups.map((g, i) => (
        <details key={g.name} open={i === 0 || g.items.some((x) => saved.includes(tagOf(x)))}>
          <summary className="cursor-pointer text-xs font-medium text-muted-foreground">
            {g.name} ({g.items.filter((x) => saved.includes(tagOf(x))).length} picked)
          </summary>
          <div role="group" aria-label={g.name} className="mt-1.5 flex flex-wrap gap-1.5">
            {g.items.map((x) => (
              <Chip key={x} on={saved.includes(tagOf(x))} onClick={() => set(tagOf(x))}>
                {x}
              </Chip>
            ))}
          </div>
        </details>
      ))}
      {other.length > 0 && (
        <div role="group" aria-label="Older tags" className="flex flex-wrap gap-1.5">
          {other.map((x) => (
            <Chip key={x} on onClick={() => set(x)} label={`${x} (older tag, tap to remove)`}>
              {x}
            </Chip>
          ))}
        </div>
      )}
    </fieldset>
  );
}
