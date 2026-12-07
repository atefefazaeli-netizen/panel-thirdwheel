import { zodResolver } from '@hookform/resolvers/zod';
import { getRouteApi, Link } from '@tanstack/react-router';
import { ArrowLeftIcon, CircleAlertIcon, CircleCheckIcon, LightbulbIcon } from 'lucide-react';
import * as React from 'react';
import { useForm, useFormContext, useWatch, type FieldErrors } from 'react-hook-form';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { ErrorState, PageHeader } from '@/components/shared';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Form } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { ApiError, errorMessage } from '@/lib/api';
import { useCan } from '@/stores/session';
import { contentApi } from '../api/content-api';
import { contentKeys, useContentLimits, useCreateContent } from '../api/queries';
import { AppPreview } from '../components/app-preview';
import { CategoriesField } from '../components/categories-field';
import { ContentImageField } from '../components/content-image-field';
import {
  Fixed,
  OutdoorDetails,
  PlacementStep,
  RankingStep,
  SkinStep,
  Step,
  TemplateStep,
  WhoStep,
} from '../components/entry-steps';
import { TemplateForm } from '../components/template-form';
import { DishFields } from '../components/dish-fields';
import { InterestsField } from '../components/interests-field';
import { OrderField } from '../components/order-field';
import { HowItWorksField } from '../components/how-it-works-field';
import { MetaTimeField } from '../components/meta-time-field';
import { MealBankFields } from '../components/meal-bank-fields';
import { dishProblems } from '../hooks/use-meal-bank';
import { useTemplateIssues } from '../hooks/use-template-issues';
import {
  AUDIENCE_LABEL,
  audienceValue,
  defaultWhere,
  emptyPlacement,
  entryTemplateOf,
  extraTabs,
  filterFields,
  homeFor,
  kindFor,
  OUT_TIMES,
  onlyFor,
  placementCatalog,
  placementLines,
  placementProblems,
  cookTiming,
  SPICY_WORLD,
  spicyGame,
  timing,
  variantFor,
  variantsFor,
  type Audience,
  type EntryTemplate,
  type PlacementChoice,
  type Skin,
  type Tab,
  type WhereValue,
  type Who,
} from '../lib/entry';
import {
  createRecipe,
  recipeCatalog,
  starterBody,
  templateOf,
  type ContentLimitsSpec,
  type CreateRecipe,
  type TemplateLimits,
} from '../lib/limits';
import { detailsToFieldErrors } from '../lib/review';
import { testId, testTitle } from '../lib/test-items';
import {
  answerPairIssues,
  slotsSentenceIssues,
  editorSchema,
  formToSnapshot,
  LIMITS,
  snapshotToForm,
  STAGE_LABEL,
  stagesValue,
  type CoupleStage,
  type EditorValues,
} from '../schemas/editor';
import { slugify } from '../schemas/new-item';

const route = getRouteApi('/_app/content/new');

/** Quizzes and games ask for their time (owner, 2 Dec); recipes ask for minutes, Outdoor for its band. */
const asksTime = (et: EntryTemplate) => et.placement !== 'cook' && et.placement !== 'outdoor';

/**
 * New content (owner, 27 Nov, "Content entry flow" v2): skin, template, where it shows, who sees it,
 * ranking, the content, and a review as the app shows it. Every technical field (id, pillar, kind,
 * deck type, screen, `only`, category keys) is set from those choices; nothing is typed but words.
 */
export function ContentNewPage() {
  const { template, skin: skinParam } = route.useSearch();
  const navigate = route.useNavigate();
  const limits = useContentLimits();
  const skin: Skin = skinParam === 'spicy' ? 'spicy' : 'light';
  const et = entryTemplateOf(template);
  const [tab, setTab] = React.useState<Tab>(et?.home ?? 'quiz');
  if (limits.error)
    return (
      <ErrorState error={limits.error} title="Could not load the templates" onRetry={() => void limits.refetch()} />
    );
  if (!limits.data) return <Skeleton className="h-96 w-full" aria-busy="true" />;
  const spec = limits.data;
  const t = templateOf(spec, template);
  const made = t ? createRecipe(t) : null;
  // A template that doesn't exist for this skin (Fill the blank on Spicy) isn't picked.
  const picked =
    et && t && made && 'recipe' in made && variantsFor(et, skin, spec).some((v) => v.template === t.template)
      ? { et, t, recipe: made.recipe }
      : null;

  const setSkin = (s: Skin) => {
    // Keep the same way to play when the other skin has it (Partner picks on Light and Spicy).
    const same = et && template ? variantsFor(et, s, spec).find((v) => v.template === template) : undefined;
    const next = same ?? (et ? variantFor(et, s, spec) : null);
    void navigate({ search: { skin: s, ...(next ? { template: next.template } : {}) } });
  };

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="New content item"
        description="Choose the template and its look (Normal or Spicy), place it, then write the words. The panel sets everything technical, and the review shows it as the app will."
        actions={
          <Button variant="ghost" asChild>
            <Link to="/content">
              <ArrowLeftIcon />
              Back to content
            </Link>
          </Button>
        }
      />
      <SkinStep skin={skin} onChange={setSkin} />
      <TemplateStep
        spec={spec}
        skin={skin}
        tab={tab}
        onTab={setTab}
        picked={picked?.t.template ?? null}
        onPick={(tpl) => void navigate({ search: { skin, template: tpl } })}
        onSkin={setSkin}
      />
      {picked && (
        <EntryForm
          key={`${picked.t.template}-${skin}`}
          spec={spec}
          et={picked.et}
          t={picked.t}
          recipe={picked.recipe}
          skin={skin}
        />
      )}
    </div>
  );
}

type Rank = Pick<EditorValues['catalog'], 'occasion' | 'time'>;

function initialPlacement(et: EntryTemplate, skin: Skin): PlacementChoice {
  const p = emptyPlacement();
  // Card deck, Draw & guess, Rock paper scissors: Play is the guide's home, so it starts switched on.
  if (et.savedHome && extraTabs(et).includes(et.home)) p.extra[et.home] = { world: '' };
  // A Spicy game: Play › Spicy, its only world there (owner, 3 Dec).
  if (spicyGame(et, skin) && extraTabs(et).includes('play')) p.extra.play = { world: SPICY_WORLD.id };
  return p;
}

function EntryForm({
  spec,
  et,
  t,
  recipe,
  skin,
}: {
  spec: ContentLimitsSpec;
  et: EntryTemplate;
  t: TemplateLimits;
  recipe: CreateRecipe;
  skin: Skin;
}) {
  const spicy = skin === 'spicy';
  const [placement, setPlacement] = React.useState<PlacementChoice>(() => initialPlacement(et, skin));
  const [where, setWhere] = React.useState<WhereValue[]>(() => defaultWhere(et));
  const [who, setWho] = React.useState<Who>('everyone');
  const [audience, setAudience] = React.useState<Audience>('all');
  const [stages, setStages] = React.useState<CoupleStage[]>([]);
  const [test, setTest] = React.useState(true);
  // A game with Do switched off is stored on Play (owner, 6 Dec).
  const pillar = homeFor(et, placement);

  const schema = React.useMemo(() => editorSchema(recipe.kind), [recipe.kind]);
  const defaults = React.useMemo(() => {
    const time = timing(et);
    const v = snapshotToForm({
      catalog: {
        title: '',
        where: defaultWhere(et),
        category: spicy ? 'spicy' : '',
        minutes: time.minutes,
        duration: time.duration,
        meta: time.meta,
        vibes: [],
        price: null,
        ...filterFields(et, t.modes),
        ...recipeCatalog(recipe, spicy),
        ...(spicy ? { only: 'spicy' } : {}),
      },
      body: starterBody(t, recipe),
    });
    return { ...v, template: t.template, recipe };
  }, [et, t, recipe, spicy]);
  const form = useForm<EditorValues>({ resolver: zodResolver(schema), defaultValues: defaults, mode: 'onChange' });

  // Placement, Where and Who write the catalog fields the API stores.
  React.useEffect(() => {
    const cat = placementCatalog(et, skin, placement);
    const opts = { shouldDirty: true, shouldValidate: true } as const;
    form.setValue('catalog.category', (cat.category as string) ?? '', opts);
    form.setValue('catalog.sub', (cat.sub as string) ?? '', opts);
    form.setValue(
      'catalog.alsoPillars',
      ((cat.alsoPillars as { pillar: Tab; category: string; sub?: string }[]) ?? []).map((a) => ({
        pillar: a.pillar,
        category: a.category,
        sub: a.sub ?? '',
      })),
      opts,
    );
    form.setValue('catalog.alsoIn', (cat.alsoIn as string[]) ?? [], opts);
    form.setValue('catalog.audience', audienceValue(audience), opts);
    form.setValue('catalog.stages', stagesValue(stages), opts);
    form.setValue('catalog.where', where, opts);
    form.setValue('catalog.only', onlyFor(skin, placement, et, who) as EditorValues['catalog']['only'], opts);
    form.setValue('catalog.skin', cat.skin === 'light' ? 'light' : null, opts);
  }, [et, skin, placement, where, who, audience, stages, form]);

  const rank = useWatch({ control: form.control, name: ['catalog.occasion', 'catalog.time'] });
  const setRank = (v: Partial<Rank>) => {
    for (const [k, val] of Object.entries(v))
      form.setValue(`catalog.${k as keyof Rank}`, val as never, { shouldDirty: true, shouldValidate: true });
  };

  return (
    <Form {...form}>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          <PlacementStep et={et} skin={skin} value={placement} onChange={setPlacement} where={where} onWhere={setWhere}>
            <CategoriesField pillar={pillar} />
          </PlacementStep>
          <WhoStep
            et={et}
            skin={skin}
            placement={placement}
            who={who}
            onWho={setWho}
            audience={audience}
            onAudience={setAudience}
            stages={stages}
            onStages={setStages}
          />
          <RankingStep occasion={rank[0]} time={rank[1]} onChange={setRank}>
            {et.placement !== 'cook' && <InterestsField />}
          </RankingStep>
          <Step
            n={6}
            title="Content"
            hint="Only this template’s fields, with its counts and rules checked as you type."
          >
            {recipe.caveat && (
              <Alert>
                <AlertTitle>Before you enter it</AlertTitle>
                <AlertDescription>{recipe.caveat}</AlertDescription>
              </Alert>
            )}
            <TitleAndId test={test} onTest={setTest} />
            <ContentImageField />
            {et.placement === 'outdoor' && <OutdoorFields />}
            {et.placement === 'cook' && <CookTimeField />}
            {asksTime(et) && <MetaTimeField template={t} required />}
            {et.placement === 'cook' && <DishFields />}
            <OrderField recipe={et.placement === 'cook'} />
            <HowItWorksField />
            <TemplateForm spec={spec} template={t} pillar={pillar} live={null} readOnly={false} entry />
            {t.template === 'cook-together' && <MealBankFields origin={false} />}
          </Step>
        </div>
        <div className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-4">
          <Step n={7} title="Review in the app">
            <AppPreview template={t} et={et} skin={skin} places={placementLines(et, skin, placement)} />
            <ReviewAndSave
              spec={spec}
              et={et}
              t={t}
              recipe={recipe}
              skin={skin}
              placement={placement}
              audience={audience}
              stages={stages}
              test={test}
            />
          </Step>
        </div>
      </div>
    </Form>
  );
}

function TitleAndId({ test, onTest }: { test: boolean; onTest: (v: boolean) => void }) {
  const { control, register, formState } = useFormContext<EditorValues>();
  const title = useWatch({ control, name: 'catalog.title' }) ?? '';
  const slug = slugify(title);
  const id = slug ? (test ? testId(slug) : slug) : '';
  const err = formState.errors.catalog?.title?.message;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <Label htmlFor="entry-title">
          Title<span className="text-destructive"> *</span>
        </Label>
        <Input id="entry-title" aria-invalid={!!err} {...register('catalog.title')} />
        <p className="text-xs text-muted-foreground">
          Id: <span className="font-mono">{id || '(made from the title)'}</span> · made by the panel, never changes.
        </p>
        {err && title !== '' && <p className="text-xs text-destructive">{err}</p>}
      </div>
      <label className="flex items-start gap-3 rounded-lg border p-3 text-sm">
        <Switch checked={test} onCheckedChange={onTest} aria-label="Test entry" />
        <span>
          <span className="font-medium">Test entry</span>
          <span className="block text-muted-foreground">
            {test
              ? `Saved as “${testTitle(title || 'Title')}”. Remove every test item in one step from Content before launch.`
              : 'A real item: no TEST mark.'}
          </span>
        </span>
      </label>
    </div>
  );
}

/** Cook together: the recipe's own time, start to finish. Shown on the card ("40 min · At home"), never a filter. */
function CookTimeField() {
  const { control, setValue } = useFormContext<EditorValues>();
  const minutes = useWatch({ control, name: 'catalog.minutes' });
  const [text, setText] = React.useState(minutes ? String(minutes) : '');
  const n = Number(text);
  const problem =
    text === ''
      ? null
      : !/^\d+$/.test(text) || n < 1
        ? 'A whole number of minutes.'
        : n > LIMITS.minutes
          ? `At most ${LIMITS.minutes} (a week).`
          : null;
  const opts = { shouldDirty: true, shouldValidate: true } as const;
  const onChange = (v: string) => {
    setText(v);
    const m = Number(v);
    const time = /^\d+$/.test(v) && m >= 1 && m <= LIMITS.minutes ? cookTiming(m) : cookTiming(0);
    setValue('catalog.minutes', time.minutes, opts);
    setValue('catalog.duration', time.minutes ? time.duration : '', opts);
    setValue('catalog.meta', time.minutes ? time.meta : 'At home', opts);
  };
  return (
    <div className="flex flex-col gap-1 rounded-lg border p-3">
      <Label htmlFor="entry-cook-minutes">
        Cooking time (minutes)<span className="text-destructive"> *</span>
      </Label>
      <Input
        id="entry-cook-minutes"
        inputMode="numeric"
        className="w-32"
        value={text}
        aria-invalid={!!problem}
        onChange={(e) => onChange(e.target.value.trim())}
      />
      <p className="text-xs text-muted-foreground">
        Start to finish, prep included. Shown on the card as{' '}
        {minutes ? `“${cookTiming(minutes).meta}”` : '“40 min · At home”'}. Info only: never a filter.
      </p>
      {problem && (
        <p className="text-xs text-destructive" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}

/** Outdoor: Time and Budget for two, written to the catalog the app's Out filters read. */
function OutdoorFields() {
  const { control, setValue } = useFormContext<EditorValues>();
  const minutes = useWatch({ control, name: 'catalog.minutes' });
  const price = useWatch({ control, name: 'catalog.price' });
  const opts = { shouldDirty: true, shouldValidate: true } as const;
  return (
    <OutdoorDetails
      minutes={minutes}
      onMinutes={(m) => {
        const label = OUT_TIMES.find((x) => x.minutes === m)?.label ?? '';
        setValue('catalog.minutes', m, opts);
        setValue('catalog.duration', label, opts);
        setValue('catalog.meta', `${label} · Out`, opts);
      }}
      price={price}
      onPrice={(p) => setValue('catalog.price', p, opts)}
    />
  );
}

/** Field errors besides the cooking time, which has its own line in the review. */
function otherErrors(errors: FieldErrors<EditorValues>): boolean {
  const { catalog, ...rest } = errors;
  return Object.keys(rest).length > 0 || Object.keys(catalog ?? {}).some((k) => k !== 'minutes');
}

function ReviewAndSave({
  spec,
  et,
  t,
  recipe,
  skin,
  placement,
  audience,
  stages,
  test,
}: {
  spec: ContentLimitsSpec;
  et: EntryTemplate;
  t: TemplateLimits;
  recipe: CreateRecipe;
  skin: Skin;
  placement: PlacementChoice;
  audience: Audience;
  stages: CoupleStage[];
  test: boolean;
}) {
  const navigate = route.useNavigate();
  const qc = useQueryClient();
  const create = useCreateContent();
  const canSubmit = useCan('content.submit');
  const [busy, setBusy] = React.useState(false);
  const [problems, setProblems] = React.useState<string[] | null>(null);
  const { control, handleSubmit, formState, setError } = useFormContext<EditorValues>();
  const pillar = homeFor(et, placement);
  const { issues } = useTemplateIssues(spec, t, pillar, null);
  const stageList = stagesValue(stages);
  const title = useWatch({ control, name: 'catalog.title' }) ?? '';
  const only = useWatch({ control, name: 'catalog.only' });
  const price = useWatch({ control, name: 'catalog.price' });
  const minutes = useWatch({ control, name: 'catalog.minutes' });
  const duration = useWatch({ control, name: 'catalog.duration' });
  const raw = useWatch({ control, name: 'raw' }) as Record<string, unknown>;
  const pairs = [
    ...answerPairIssues(raw ?? {}).map((i) => `Statement ${Number(i.path[2]) + 1}: ${i.message}`),
    ...slotsSentenceIssues(raw ?? {}).map((i) => i.message),
  ];

  const placeErrors = placementProblems(et, skin, placement);
  const blocking = issues.filter((i) => i.blocksApprove);
  const advice = issues.filter((i) => i.severity === 'advice');
  const saveErrors = [
    ...(title.trim() ? [] : ['Title: write one.']),
    ...placeErrors,
    ...pairs,
    ...(et.placement === 'outdoor' && price == null ? ['Budget for two: pick Free or enter an amount.'] : []),
    ...(et.placement === 'cook' && !minutes ? ['Cooking time: enter the minutes, start to finish.'] : []),
    ...(asksTime(et) && !duration?.trim() ? ['Time it takes: enter it, like “15–20 min”.'] : []),
    ...(et.placement === 'cook' ? dishProblems(raw?.mealBank) : []),
    ...(otherErrors(formState.errors) && title.trim() && !placeErrors.length
      ? ['Some content can’t be saved yet: see the fields marked in red.']
      : []),
  ];
  const lines = placementLines(et, skin, placement);
  const name = et.n === 4 ? `You or Me · ${skin === 'spicy' ? 'Spin the bottle' : 'Swipe to choose'}` : et.name;

  const save = (send: boolean) =>
    handleSubmit(
      async (values) => {
        setProblems(null);
        setBusy(true);
        try {
          const snapshot = formToSnapshot(values);
          const extra = placementCatalog(et, skin, placement);
          const catalog = { ...snapshot.catalog } as Record<string, unknown>;
          if (extra.alsoSubs) catalog.alsoSubs = extra.alsoSubs;
          const filters = filterFields(et, t.modes);
          if (filters.need) catalog.need = filters.need;
          if (test) catalog.title = testTitle(String(catalog.title));
          const slug = slugify(values.catalog.title);
          const item = await create.mutateAsync({
            id: test ? testId(slug) : slug,
            code: null,
            pillar,
            kind: kindFor(et, placement, recipe.kind),
            snapshot: { ...snapshot, catalog: catalog as typeof snapshot.catalog },
          });
          if (send) {
            const sent = await contentApi.submit(item.id, item.rev);
            qc.setQueryData(contentKeys.item(sent.id), sent);
            void qc.invalidateQueries({ queryKey: contentKeys.lists() });
            toast.success(`Created ${item.id} and sent it for review`);
          } else toast.success(`Created ${item.id} as a draft`);
          await navigate({ to: '/content/$id', params: { id: item.id }, search: { tab: 'content' } });
        } catch (e) {
          if (e instanceof ApiError && Array.isArray(e.details) && e.details.length) {
            const details = e.details as string[];
            // The server's field errors (e.g. "catalog.order: …") also show under their field.
            for (const m of detailsToFieldErrors(details).mapped)
              setError(m.path as Parameters<typeof setError>[0], { type: 'server', message: m.message });
            setProblems(details);
          } else toast.error(errorMessage(e));
        } finally {
          setBusy(false);
        }
      },
      () => toast.error('Some fields need attention before saving.'),
    )();

  return (
    <div className="flex flex-col gap-3">
      <p className="rounded-md bg-muted/60 p-3 text-sm">
        <b>{name}</b>
        {t.skins.length > 1 || et.n === 4 ? `, ${skin === 'spicy' ? 'Spicy' : 'Normal'}` : ''}.{' '}
        {lines.length ? `Shows on ${lines.join(' · ')}.` : 'Not placed yet.'} Seen by{' '}
        {only === 'spicy'
          ? 'adults with Spicy on'
          : only === 'kids'
            ? 'families with kids only'
            : only === 'ld'
              ? 'long-distance couples only'
              : only === 'opt-in'
                ? 'couples who turned on Someday Talks'
                : 'everyone'}
        {audience !== 'all' ? ` (${AUDIENCE_LABEL[audience].toLowerCase()} only)` : ''}
        {stageList.length ? `, together ${stageList.map((x) => STAGE_LABEL[x]).join(' or ')}` : ''}.
      </p>
      {problems && (
        <Alert variant="destructive">
          <AlertTitle>The server did not accept this item</AlertTitle>
          <AlertDescription>
            <ul className="list-disc pl-4">
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}
      <ul className="flex flex-col gap-1 text-sm" aria-label="Checks">
        {saveErrors.map((m) => (
          <li key={m} className="flex gap-2 text-destructive">
            <CircleAlertIcon className="mt-0.5 size-4 shrink-0" />
            {m}
          </li>
        ))}
        {blocking.slice(0, 6).map((i, k) => (
          <li key={`b${k}`} className="flex gap-2 text-destructive">
            <CircleAlertIcon className="mt-0.5 size-4 shrink-0" />
            <span>
              {i.message} <span className="text-muted-foreground">(blocks approval)</span>
            </span>
          </li>
        ))}
        {blocking.length > 6 && (
          <li className="text-xs text-destructive">and {blocking.length - 6} more in the content above</li>
        )}
        {advice.slice(0, 3).map((i, k) => (
          <li key={`a${k}`} className="flex gap-2 text-warning">
            <LightbulbIcon className="mt-0.5 size-4 shrink-0" />
            {i.message}
          </li>
        ))}
        {!saveErrors.length && !blocking.length && (
          <li className="flex gap-2 text-success">
            <CircleCheckIcon className="mt-0.5 size-4 shrink-0" />
            Nothing blocks approval.
          </li>
        )}
      </ul>
      {(placement.cats.length > 1 || placement.worlds.length > 1) && (
        <Fixed>
          Several categories are saved as one main category plus extra ones the app reads. Search and filters on the
          server use the main one.
        </Fixed>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={busy || saveErrors.length > 0}
          onClick={() => void save(false)}
        >
          Create draft
        </Button>
        {canSubmit && (
          <Button
            type="button"
            disabled={busy || saveErrors.length > 0 || blocking.length > 0}
            onClick={() => void save(true)}
          >
            Create and send for review
          </Button>
        )}
      </div>
      {!canSubmit && (
        <p className="text-xs text-muted-foreground">
          <Badge variant="outline" className="mr-1 font-normal">
            Your role
          </Badge>
          can save drafts; someone with Send for review sends it on.
        </p>
      )}
    </div>
  );
}
