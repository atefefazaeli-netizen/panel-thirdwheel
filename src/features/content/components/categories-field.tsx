// Explore categories on an item (owner, 7 Dec): on every tab the item is on, any number of categories of
// its own world and of All worlds, as the content pack says. The first on a tab is its main one there.
// Stored as ids in `catalog.categories`; a change goes live on approval like any other.
import { Link } from '@tanstack/react-router';
import { StarIcon } from 'lucide-react';
import { useFormContext, useWatch } from 'react-hook-form';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { ApiError } from '@/lib/api/errors';
import { useCategories } from '../api/queries';
import {
  ALL_WORLDS,
  CATEGORY_LINKS_MAX,
  itemWorlds,
  mainOn,
  placementProblems,
  tabsWithoutCategory,
  scopeLabel,
  scopeOf,
  TAB_NAME,
  type ExploreCategory,
} from '../lib/categories';
import type { Tab } from '../lib/entry';
import type { EditorValues } from '../schemas/editor';

/** The deck's `type` from the editor's deck JSON, or '' (a Do game board makes Nights in its world on Do). */
function deckTypeOf(text: string | undefined): string {
  const m = /"type"\s*:\s*"([^"]*)"/.exec(text ?? '');
  return m?.[1] ?? '';
}

export function CategoriesField({ pillar, disabled = false }: { pillar: Tab; disabled?: boolean }) {
  const { control, setValue } = useFormContext<EditorValues>();
  const [category, alsoPillars, alsoIn, only, picked, deckText] = useWatch({
    control,
    name: [
      'catalog.category',
      'catalog.alsoPillars',
      'catalog.alsoIn',
      'catalog.only',
      'catalog.categories',
      'body.deckText',
    ],
  });
  const list = useCategories();
  const all = list.data ?? [];
  const ids = picked ?? [];
  const catalog = { category, alsoPillars, alsoIn, only, categories: ids };
  const body = { deck: { type: deckTypeOf(deckText) } };
  const worlds = itemWorlds(pillar, catalog, body);
  const tabs = (Object.keys(worlds) as Tab[]).sort(
    (a, b) => ['quiz', 'play', 'do'].indexOf(a) - ['quiz', 'play', 'do'].indexOf(b),
  );
  const write = (next: string[]) => setValue('catalog.categories', next, { shouldDirty: true, shouldValidate: true });
  const full = ids.length >= CATEGORY_LINKS_MAX;
  const toggle = (c: ExploreCategory, on: boolean) =>
    write(on ? (full ? ids : [...ids, c.id]) : ids.filter((x) => x !== c.id));
  const makeMain = (c: ExploreCategory) => write([c.id, ...ids.filter((x) => x !== c.id)]);

  if (list.error instanceof ApiError && list.error.status === 404)
    return (
      <p className="text-sm text-muted-foreground">
        Explore categories wait for the server update. Until then the item shows by its world, as today.
      </p>
    );
  if (list.isPending) return <p className="text-sm text-muted-foreground">Loading the categories…</p>;
  if (list.error) return <p className="text-sm text-destructive">Couldn’t load the categories.</p>;
  if (!tabs.length)
    return <p className="text-sm text-muted-foreground">Pick where the item shows first: its categories follow.</p>;

  const problems = placementProblems(pillar, catalog, all, body);
  const group = (tab: Tab, scope: string) => {
    const options = all
      .filter((c) => c.tab === tab && c.scope === scope && (c.active || ids.includes(c.id)))
      .sort((a, b) => a.order - b.order);
    const label = `${TAB_NAME[tab]} › ${scopeLabel(tab, scope)}`;
    return (
      <fieldset key={`${tab}-${scope}`} className="flex flex-col gap-1.5">
        <legend className="mb-1 text-sm font-medium">
          {scope === ALL_WORLDS ? 'All worlds' : `In ${scopeLabel(tab, scope)}`}
        </legend>
        {scopeOf(tab, scope)?.note && <p className="text-xs text-muted-foreground">{scopeOf(tab, scope)!.note}</p>}
        {options.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No categories in {label} yet.{' '}
            <Link
              to="/content/categories"
              search={{ tab, scope }}
              className="underline underline-offset-2"
              target="_blank"
            >
              Add them on Categories
            </Link>
            .
          </p>
        ) : (
          <div role="group" aria-label={label} className="flex flex-col gap-1">
            {options.map((c) => {
              const on = ids.includes(c.id);
              const main = mainOn(tab, ids, all) === c.id;
              return (
                <div key={c.id} className="flex items-center gap-2 text-sm">
                  <Checkbox
                    id={`cat-pick-${c.id}`}
                    checked={on}
                    disabled={disabled || (full && !on)}
                    onCheckedChange={(v) => toggle(c, v === true)}
                    aria-label={`${label} › ${c.name}`}
                  />
                  <label htmlFor={`cat-pick-${c.id}`} className="cursor-pointer">
                    {c.name}
                  </label>
                  {!c.active && (
                    <Badge variant="outline" className="text-muted-foreground">
                      Switched off
                    </Badge>
                  )}
                  {main && <Badge variant="secondary">Main on {TAB_NAME[tab]}</Badge>}
                  {on && !main && !disabled && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-6 px-2 text-xs"
                      onClick={() => makeMain(c)}
                      aria-label={`Make ${c.name} the main category on ${TAB_NAME[tab]}`}
                    >
                      <StarIcon />
                      Make main
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </fieldset>
    );
  };

  return (
    <div className="flex flex-col gap-4" data-testid="categories-field">
      {tabs.map((tab) => (
        <div key={tab} className="flex flex-col gap-3 rounded-lg border p-3">
          <p className="text-sm font-semibold">{TAB_NAME[tab]}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            {worlds[tab]!.filter((w) => scopeOf(tab, w)?.tile).map((w) => group(tab, w))}
            {group(tab, ALL_WORLDS)}
          </div>
          {tabsWithoutCategory(pillar, catalog, all, body).includes(tab) && (
            <p className="text-xs text-muted-foreground">
              No category on {TAB_NAME[tab]} yet: the item shows in no titled row there.
            </p>
          )}
        </div>
      ))}
      {full && (
        <p className="text-sm text-muted-foreground">
          {CATEGORY_LINKS_MAX} categories, the most an item can have: untick one to pick another.
        </p>
      )}
      {problems.length > 0 && (
        <div className="flex flex-col gap-1 text-sm text-destructive">
          <p>The server refuses to save these: untick them.</p>
          <ul aria-label="Category problems" className="list-disc pl-5">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
