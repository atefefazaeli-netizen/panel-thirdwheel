import { PlusIcon, Trash2Icon } from 'lucide-react';
import { useFieldArray, useFormContext } from 'react-hook-form';
import {
  FormFieldMultiSelect,
  FormFieldNumber,
  FormFieldSelect,
  FormFieldSwitch,
  FormFieldTags,
  FormFieldText,
  FormFieldTextarea,
} from '@/components/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ONLY_VALUES, WHERES } from '../api/types';
import { categoryLabel, ONLY_LABEL, PILLAR_LABEL, WHERE_LABEL } from '../lib/labels';
import {
  HOW_YOU_PLAY,
  LIMITS,
  PLAY_VALUES,
  RANK_TAGS,
  RECIPE_ORDER,
  RECIPE_ORDER_HELP,
  VIBES,
  type EditorValues,
} from '../schemas/editor';

export function CatalogTab({
  categories,
  kind,
  lockedSub,
  pillar,
  templateMode = false,
}: {
  categories: string[];
  kind: string;
  /** Template mode: the body (description and the rest) is edited on the Content tab, so its card is hidden. */
  templateMode?: boolean;
  /** The item's home tab: extra tabs are the other two. */
  pillar?: 'quiz' | 'play' | 'do';
  /** Template mode: the sub-category that keeps the item on its board (Cook together). */
  lockedSub?: string;
}) {
  const { control } = useFormContext<EditorValues>();
  const isGame = kind.startsWith('play') || kind === 'type-play';
  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Explore row</CardTitle>
          <CardDescription>What Explore shows and filters on.</CardDescription>
        </CardHeader>
        <CardContent className="grid items-start gap-4 md:grid-cols-6">
          <FormFieldText
            control={control}
            name="catalog.title"
            label="Title"
            maxLength={LIMITS.title}
            className="md:col-span-4"
          />
          <FormFieldText
            control={control}
            name="catalog.emoji"
            label="Emoji"
            className="md:col-span-2"
            placeholder="Optional"
          />
          <FormFieldText
            control={control}
            name="catalog.meta"
            label="Meta line"
            maxLength={200}
            placeholder="Under 5 min · Two phones"
            className="md:col-span-6"
          />
          <FormFieldMultiSelect
            control={control}
            name="catalog.where"
            label="Where"
            options={WHERES.map((w) => ({ value: w, label: WHERE_LABEL[w]! }))}
            className="md:col-span-6"
          />
          <FormFieldSelect
            control={control}
            name="catalog.category"
            label="Category"
            options={categories.map((c) => ({ value: c, label: categoryLabel(c) }))}
            className="md:col-span-3"
          />
          <FormFieldText
            control={control}
            name="catalog.sub"
            label="Sub-category"
            placeholder="The Basics"
            className="md:col-span-3"
            disabled={!!lockedSub}
            description={lockedSub ? `Set by the template: ${lockedSub}.` : undefined}
          />
          <FormFieldNumber
            control={control}
            name="catalog.minutes"
            label="Minutes"
            min={1}
            max={LIMITS.minutes}
            suffix="min"
            className="md:col-span-2"
          />
          <FormFieldText
            control={control}
            name="catalog.duration"
            label="Duration label"
            placeholder="5–15 min"
            className="md:col-span-2"
          />
          <FormFieldNumber
            control={control}
            name="catalog.price"
            label="Price for two"
            min={0}
            step={0.01}
            suffix="USD"
            description="Empty = free."
            className="md:col-span-2"
          />
          {lockedSub === 'Cook together' && (
            <FormFieldNumber
              control={control}
              name="catalog.order"
              label="Order"
              min={RECIPE_ORDER.min}
              max={RECIPE_ORDER.max}
              step={1}
              description={RECIPE_ORDER_HELP}
              className="md:col-span-2"
            />
          )}
          <FormFieldMultiSelect
            control={control}
            name="catalog.vibes"
            label="Vibes"
            options={VIBES.map((v) => ({ value: v, label: v[0]!.toUpperCase() + v.slice(1) }))}
            className="md:col-span-6"
          />
          <FormFieldSelect
            control={control}
            name="catalog.play"
            label={isGame ? 'Play (phones)' : 'Play'}
            noneLabel="Not set"
            options={PLAY_VALUES.map((v) => ({ value: v, label: v === 'one-phone' ? 'One phone' : 'Two phones' }))}
            className="md:col-span-3"
          />
          <FormFieldSelect
            control={control}
            name="catalog.only"
            label="Shows only when"
            noneLabel="Everyone"
            options={ONLY_VALUES.map((o) => ({ value: o, label: ONLY_LABEL[o]! }))}
            className="md:col-span-3"
          />
          <FormFieldSwitch
            control={control}
            name="catalog.sensitive"
            label="Sensitive"
            description="Sensitive quizzes become a Private match: answers stay sealed until both have answered."
            className="md:col-span-6"
          />
        </CardContent>
      </Card>
      {!templateMode && (
        <Card>
          <CardHeader>
            <CardTitle>Card screen text</CardTitle>
            <CardDescription>Lines the card screens show around the cards and steps.</CardDescription>
          </CardHeader>
          <CardContent className="grid items-start gap-4 md:grid-cols-2">
            <FormFieldTextarea
              control={control}
              name="body.intro"
              label="Intro"
              description="Do cards: the blurb under the title."
              rows={2}
              maxLength={LIMITS.text}
              className="md:col-span-2"
            />
            <FormFieldTextarea
              control={control}
              name="body.followUp"
              label="Follow-up chip"
              description="Opens Third Ear from the result."
              rows={2}
              maxLength={LIMITS.text}
            />
            <FormFieldSelect
              control={control}
              name="body.howYouPlay"
              label="How you play"
              noneLabel="Not set"
              options={HOW_YOU_PLAY.map((v) => ({ value: v, label: v }))}
            />
            <FormFieldTags
              control={control}
              name="body.need"
              label="What you need"
              max={LIMITS.list}
              className="md:col-span-2"
            />
            <FormFieldTextarea
              control={control}
              name="body.howItPlays"
              label="How it plays"
              rows={2}
              maxLength={LIMITS.text}
            />
            <FormFieldTextarea
              control={control}
              name="body.how"
              label="How (live and shelf games)"
              rows={2}
              maxLength={LIMITS.text}
            />
            <FormFieldTextarea
              control={control}
              name="body.safety"
              label="Safety line"
              rows={2}
              maxLength={LIMITS.text}
              className="md:col-span-2"
            />
          </CardContent>
        </Card>
      )}
      <TagsCard categories={categories} pillar={pillar} />
    </div>
  );
}

const TAG_LABEL: Record<string, string> = {
  anniversary: 'Anniversary',
  birthday: 'Birthday',
  celebration: 'Celebration',
  gift: 'Gift',
  evening: 'Evening',
  weekend: 'Weekend',
  late: 'Late night',
  women: 'Women',
  men: 'Men',
};
const opts = (values: readonly string[]) => values.map((v) => ({ value: v, label: TAG_LABEL[v] ?? v }));

/**
 * The content guide's data-entry tags (helpers, never shown to people): occasion, time and audience
 * lift an item in Explore's ranking and never hide it; extra tabs list it on up to two more tabs.
 * Apart-only and family are "Shows only when" above (Long distance, Kids at home).
 */
function TagsCard({ categories, pillar }: { categories: string[]; pillar?: 'quiz' | 'play' | 'do' }) {
  const { control } = useFormContext<EditorValues>();
  const extra = useFieldArray({ control, name: 'catalog.alsoPillars' });
  const others = (['quiz', 'play', 'do'] as const).filter((p) => p !== pillar);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Tags</CardTitle>
        <CardDescription>
          Helpers for Explore, never shown to people. Occasion, time and audience only lift an item; they never hide it.
          Apart-only and family are under “Shows only when”.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 md:grid-cols-6">
        <FormFieldSelect
          control={control}
          name="catalog.occasion"
          label="Occasion"
          noneLabel="None"
          options={opts(RANK_TAGS.occasion)}
          description="Rises in the 14 days before the couple’s anniversary or a birthday."
          className="md:col-span-2"
        />
        <FormFieldSelect
          control={control}
          name="catalog.time"
          label="Time"
          noneLabel="None"
          options={opts(RANK_TAGS.time)}
          description="Rises at that time of the week or day."
          className="md:col-span-2"
        />
        <FormFieldSelect
          control={control}
          name="catalog.audience"
          label="Audience"
          noneLabel="None"
          options={opts(RANK_TAGS.audience)}
          description="A light lift for that gender only."
          className="md:col-span-2"
        />
        <fieldset className="flex flex-col gap-2 md:col-span-6" aria-label="Extra tabs">
          <legend className="text-sm font-medium">Extra tabs</legend>
          <p className="text-xs text-muted-foreground">
            Up to two other tabs this item also shows on, each with its tile there and, optionally, the category inside
            it (for example Do › nights-in › From your quizzes). It still shows once per page.
          </p>
          <datalist id="tile-options">
            {categories.map((c) => (
              <option key={c} value={c}>
                {categoryLabel(c)}
              </option>
            ))}
          </datalist>
          {extra.fields.map((f, i) => (
            <div key={f.id} className="grid items-end gap-2 md:grid-cols-[10rem_1fr_1fr_auto]">
              <FormFieldSelect
                control={control}
                name={`catalog.alsoPillars.${i}.pillar`}
                label={`Tab ${i + 1}`}
                options={others.map((p) => ({ value: p, label: PILLAR_LABEL[p] }))}
              />
              <FormFieldText
                control={control}
                name={`catalog.alsoPillars.${i}.category`}
                label="Tile"
                listId="tile-options"
              />
              <FormFieldText
                control={control}
                name={`catalog.alsoPillars.${i}.sub`}
                label="Category inside (optional)"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Remove extra tab ${i + 1}`}
                onClick={() => extra.remove(i)}
              >
                <Trash2Icon />
              </Button>
            </div>
          ))}
          {extra.fields.length < 2 && others.length > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-fit"
              onClick={() =>
                extra.append({
                  pillar: others.find((p) => !extra.fields.some((x) => x.pillar === p)) ?? others[0]!,
                  category: '',
                  sub: '',
                })
              }
            >
              <PlusIcon />
              Add an extra tab
            </Button>
          )}
        </fieldset>
      </CardContent>
    </Card>
  );
}
