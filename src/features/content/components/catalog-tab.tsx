import { PlusIcon, Trash2Icon } from 'lucide-react';
import { useFieldArray, useFormContext, useWatch } from 'react-hook-form';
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
import { Switch } from '@/components/ui/switch';
import { CategoriesField } from './categories-field';
import { ContentImageField } from './content-image-field';
import { StageTicks } from './entry-steps';
import { ONLY_VALUES, WHERES } from '../api/types';
import { categoryLabel, NEW_WORLDS, ONLY_LABEL, PILLAR_LABEL, WHERE_LABEL } from '../lib/labels';
import {
  AUDIENCE_HELP,
  COUPLE_AUDIENCES,
  HOW_YOU_PLAY,
  LIMITS,
  PLAY_VALUES,
  RANK_TAGS,
  VIBES,
  WARM_UP,
  WARM_UP_HELP,
  type EditorValues,
} from '../schemas/editor';
import type { TemplateLimits } from '../lib/limits';
import { ExploreStayField } from './explore-stay-field';
import { HowItWorksField } from './how-it-works-field';
import { InterestsField } from './interests-field';
import { MetaTimeField } from './meta-time-field';
import { OrderField } from './order-field';

export function CatalogTab({
  categories,
  kind,
  lockedSub,
  pillar,
  templateMode = false,
  template = null,
}: {
  categories: string[];
  kind: string;
  /** Template mode: the body (description and the rest) is edited on the Content tab, so its card is hidden. */
  templateMode?: boolean;
  /** The item's home tab: extra tabs are the other two. */
  pillar?: 'quiz' | 'play' | 'do';
  /** Template mode: the sub-category that keeps the item on its board (Cook together). */
  lockedSub?: string;
  /** The board the item plays: its count goes into the meta line with the time (owner, 2 Dec). */
  template?: TemplateLimits | null;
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
          <div className="md:col-span-6">
            <ContentImageField />
          </div>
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
            options={withNewWorlds(categories, pillar).map((c) => ({ value: c, label: categoryLabel(c) }))}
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
          {template && lockedSub !== 'Cook together' ? (
            <MetaTimeField template={template} className="md:col-span-4" />
          ) : (
            <FormFieldText
              control={control}
              name="catalog.duration"
              label="Duration label"
              placeholder="5–15 min"
              className="md:col-span-2"
            />
          )}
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
          <OrderField recipe={lockedSub === 'Cook together'} className="md:col-span-2" />
          <HowItWorksField className="md:col-span-6" />
          <ExploreStayField pillar={pillar} kind={kind} className="md:col-span-6" />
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
      {pillar && (
        <Card>
          <CardHeader>
            <CardTitle>Explore categories</CardTitle>
            <CardDescription>
              The titled rows this item shows under, on every tab it is on: in its world and in All worlds. The first on
              a tab is its main one there.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <CategoriesField pillar={pillar} />
          </CardContent>
        </Card>
      )}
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
      <TagsCard categories={categories} pillar={pillar} recipe={lockedSub === 'Cook together'} />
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
  women: 'Women (older value, kept)',
  men: 'Men (older value, kept)',
  'two-women': 'Two women',
  'two-men': 'Two men',
};
/** The server's categories plus Warm-up and Connect again on Quiz and Play, before any item uses them. */
const withNewWorlds = (categories: string[], pillar?: 'quiz' | 'play' | 'do') => [
  ...new Set([...categories, ...(pillar === 'quiz' || pillar === 'play' ? NEW_WORLDS[pillar] : [])]),
];
const opts = (values: readonly string[]) => values.map((v) => ({ value: v, label: TAG_LABEL[v] ?? v }));

/**
 * Audience (owner, 30 Nov): All couples (no value), Two women or Two men. An item that still has the
 * older women / men value keeps it (listed as kept) until someone picks one of these.
 */
function AudienceSelect() {
  const { control } = useFormContext<EditorValues>();
  const value = useWatch({ control, name: 'catalog.audience' });
  const older = value === 'women' || value === 'men' ? [value] : [];
  return (
    <FormFieldSelect
      control={control}
      name="catalog.audience"
      label="Audience"
      noneLabel="All couples"
      options={opts([...COUPLE_AUDIENCES, ...older])}
      description={AUDIENCE_HELP}
      className="md:col-span-2"
    />
  );
}

/** Owner, 6 Dec: "Who sees it: stage", three tick boxes (`catalog.stages`; all three or none = all couples). */
function StageField() {
  const { control, setValue } = useFormContext<EditorValues>();
  const stages = useWatch({ control, name: 'catalog.stages' }) ?? [];
  return (
    <StageTicks
      value={stages}
      onChange={(s) => setValue('catalog.stages', s, { shouldDirty: true, shouldValidate: true })}
    />
  );
}

/** Owner, 30 Nov: Quiz and Play items can also list in Warm-up (`catalog.alsoIn`). */
function WarmUpSwitch() {
  const { control, setValue } = useFormContext<EditorValues>();
  const alsoIn = useWatch({ control, name: 'catalog.alsoIn' }) ?? [];
  const on = alsoIn.includes(WARM_UP);
  return (
    <label className="flex items-start gap-3 rounded-md border p-3 text-sm md:col-span-6">
      <Switch
        checked={on}
        aria-label="Also in Warm-up"
        onCheckedChange={(v) =>
          setValue(
            'catalog.alsoIn',
            v ? [...alsoIn.filter((x) => x !== WARM_UP), WARM_UP] : alsoIn.filter((x) => x !== WARM_UP),
            {
              shouldDirty: true,
              shouldValidate: true,
            },
          )
        }
      />
      <span>
        <span className="font-medium">Also in Warm-up</span>
        <span className="block text-muted-foreground">{WARM_UP_HELP}</span>
      </span>
    </label>
  );
}

/**
 * The content guide's data-entry tags (helpers, never shown to people): occasion, time and audience
 * lift an item in Explore's ranking and never hide it; extra tabs list it on up to two more tabs.
 * Apart-only and family are "Shows only when" above (Long distance, Kids at home).
 */
function TagsCard({
  categories,
  pillar,
  recipe,
}: {
  categories: string[];
  pillar?: 'quiz' | 'play' | 'do';
  /** Cook together: interests are picked in the meal box (they also feed the dish suggestions). */
  recipe?: boolean;
}) {
  const { control } = useFormContext<EditorValues>();
  const extra = useFieldArray({ control, name: 'catalog.alsoPillars' });
  const others = (['quiz', 'play', 'do'] as const).filter((p) => p !== pillar);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Tags</CardTitle>
        <CardDescription>
          Helpers for Explore, never shown to people. Occasion and time only lift an item; they never hide it. Audience
          and stage decide who can see it. Apart-only and family are under “Shows only when”.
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
        <AudienceSelect />
        <div className="md:col-span-6">
          <StageField />
        </div>
        {(pillar === 'quiz' || pillar === 'play') && <WarmUpSwitch />}
        {!recipe && (
          <div className="md:col-span-6">
            <InterestsField />
          </div>
        )}
        <fieldset className="flex flex-col gap-2 md:col-span-6" aria-label="Extra tabs">
          <legend className="text-sm font-medium">Extra tabs</legend>
          <p className="text-xs text-muted-foreground">
            Up to two other tabs this item also shows on, each with its tile there and, optionally, the category inside
            it (for example Do › nights-in › From your quizzes). It still shows once per page.
          </p>
          <datalist id="tile-options">
            {withNewWorlds(categories, 'quiz').map((c) => (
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
