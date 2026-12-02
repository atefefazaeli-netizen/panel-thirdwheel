import { mealList } from '../hooks/use-meal-bank';
import { useFormContext } from 'react-hook-form';
import { AVOID_OPTIONS, extras, INTEREST_GROUPS, interestLabels, tagOf, toggle } from '../lib/meal-options';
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

/** Interests the dish suits: the app's interest chips, so it reaches couples who picked them. */
export function InterestChips({ value, onChange }: { value: unknown; onChange: Change }) {
  const { setValue } = useFormContext<EditorValues>();
  const saved = mealList(value);
  const offered = INTEREST_GROUPS.flatMap((g) => g.items.map(tagOf));
  const other = extras(saved, offered);
  const set = (tag: string) => {
    const tags = toggle(saved, tag);
    onChange('tags', tags);
    // Explore reads catalog.interests on every item (owner, 2 Dec): the same picks, as the app spells them.
    setValue('catalog.interests', interestLabels(tags), { shouldDirty: true });
  };
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-sm font-medium">Interests it suits</legend>
      <p className="text-xs text-muted-foreground">
        The same chips couples pick in the app. The dish ranks higher for couples who picked them.
      </p>
      {INTEREST_GROUPS.map((g, i) => (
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
