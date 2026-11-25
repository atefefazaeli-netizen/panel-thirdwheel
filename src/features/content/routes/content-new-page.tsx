import { zodResolver } from '@hookform/resolvers/zod';
import { getRouteApi, Link } from '@tanstack/react-router';
import { ArrowLeftIcon } from 'lucide-react';
import * as React from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';
import { ErrorState, PageHeader } from '@/components/shared';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Form } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ApiError, errorMessage } from '@/lib/api';
import { useContentFacets, useContentLimits, useCreateContent } from '../api/queries';
import { CatalogTab } from '../components/catalog-tab';
import { TemplateForm } from '../components/template-form';
import { GUIDE_GROUP_LABEL, GUIDE_TEMPLATES, type GuideGroup } from '../lib/guide';
import {
  createRecipe,
  hasSkinChoice,
  MODE_LABEL,
  recipeCatalog,
  starterBody,
  templateOf,
  type ContentLimitsSpec,
  type CreateRecipe,
  type TemplateLimits,
} from '../lib/limits';
import { testId, testTitle } from '../lib/test-items';
import { KIND_LABEL, PILLAR_LABEL } from '../lib/labels';
import { editorSchema, formToSnapshot, snapshotToForm, type EditorValues } from '../schemas/editor';
import { slugify } from '../schemas/new-item';

const route = getRouteApi('/_app/content/new');

/**
 * New content, template first: pick the template (and its skin where it has both), then fill in only
 * that template's fields. Templates come from GET admin/content/limits; content that fits none can't
 * be created.
 */
export function ContentNewPage() {
  const { template, skin } = route.useSearch();
  const limits = useContentLimits();
  if (limits.error)
    return (
      <ErrorState error={limits.error} title="Could not load the templates" onRetry={() => void limits.refetch()} />
    );
  if (!limits.data) return <Skeleton className="h-96 w-full" aria-busy="true" />;
  const t = templateOf(limits.data, template);
  const made = t ? createRecipe(t) : null;
  if (t && made && 'recipe' in made && (!hasSkinChoice(t) || skin))
    return (
      <NewItemForm
        key={`${t.template}-${skin}`}
        template={t}
        recipe={made.recipe}
        spicy={skin === 'spicy' || t.spicy === 'only'}
      />
    );
  return <TemplatePicker spec={limits.data} picked={t?.template} />;
}

function TemplatePicker({ spec, picked }: { spec: ContentLimitsSpec; picked?: string }) {
  const navigate = route.useNavigate();
  const groups: GuideGroup[] = ['quiz', 'game', 'play', 'do'];
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="New content item"
        description="Pick its template first (the 16 templates of the content guide). The form then shows only that template’s fields, with its counts and rules. Content that fits no template can’t be created."
        actions={
          <Button variant="ghost" asChild>
            <Link to="/content">
              <ArrowLeftIcon />
              Back to content
            </Link>
          </Button>
        }
      />
      {groups.map((g) => (
        <section key={g} className="flex flex-col gap-3" aria-label={`${GUIDE_GROUP_LABEL[g]} templates`}>
          <h2 className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">
            {GUIDE_GROUP_LABEL[g]}
          </h2>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {GUIDE_TEMPLATES.filter((x) => x.group === g).map((gt) => {
              const options = gt.variants.map((v) => {
                const t = templateOf(spec, v.template);
                const made = t ? createRecipe(t) : null;
                return {
                  v,
                  t,
                  ok: !!made && 'recipe' in made,
                  reason: made && 'reason' in made ? made.reason : !t ? 'Not in the API’s templates yet.' : null,
                };
              });
              const first = options.find((o) => o.t)?.t;
              const caveat = options
                .map((o) => (o.t ? createRecipe(o.t) : null))
                .find((m) => m && 'recipe' in m && m.recipe.caveat);
              return (
                <Card
                  key={gt.n}
                  className={options.some((o) => o.v.template === picked) ? 'ring-2 ring-primary' : undefined}
                >
                  <CardHeader>
                    <CardTitle className="text-base">
                      {gt.n}. {gt.name}
                    </CardTitle>
                    <CardDescription>{gt.what}</CardDescription>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-2 text-xs text-muted-foreground">
                    {first && <p>{first.modes.map((m) => MODE_LABEL[m]).join(' · ')}</p>}
                    {gt.note && <p>{gt.note}</p>}
                    {caveat && 'recipe' in caveat && <p className="text-warning">{caveat.recipe.caveat}</p>}
                    {options
                      .filter((o) => !o.ok && o.reason)
                      .map((o) => (
                        <p key={o.v.label}>{o.reason}</p>
                      ))}
                  </CardContent>
                  {options.length > 0 && (
                    <CardFooter className="mt-auto flex flex-wrap gap-2">
                      {options.map((o, i) => (
                        <Button
                          key={o.v.label}
                          size="sm"
                          variant={i === 0 ? 'default' : 'outline'}
                          disabled={!o.ok}
                          aria-label={`${gt.name}: ${o.v.label}`}
                          onClick={() =>
                            void navigate({
                              search: { template: o.v.template, ...(o.v.skin ? { skin: o.v.skin } : {}) },
                            })
                          }
                        >
                          {o.v.label}
                        </Button>
                      ))}
                    </CardFooter>
                  )}
                </Card>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

function NewItemForm({
  template: t,
  recipe,
  spicy,
}: {
  template: TemplateLimits;
  recipe: CreateRecipe;
  spicy: boolean;
}) {
  const navigate = route.useNavigate();
  const limits = useContentLimits();
  const facets = useContentFacets();
  const create = useCreateContent();
  const [id, setId] = React.useState('');
  const [idTouched, setIdTouched] = React.useState(false);
  const [code, setCode] = React.useState('');
  const [tab, setTab] = React.useState<'catalog' | 'content'>('catalog');
  const [problems, setProblems] = React.useState<string[] | null>(null);
  // A test entry for the TestFlight build: "TEST · " title and "test-" id, removed in one step later.
  const [test, setTest] = React.useState(true);

  const schema = React.useMemo(() => editorSchema(recipe.kind), [recipe.kind]);
  const defaults = React.useMemo(() => {
    const v = snapshotToForm({
      catalog: {
        title: '',
        where: ['anywhere'],
        category: spicy ? 'spicy' : '',
        minutes: recipe.pillar === 'do' ? 45 : 5,
        vibes: [],
        price: null,
        ...recipeCatalog(recipe, spicy),
        ...(spicy ? { only: 'spicy' } : {}),
      },
      body: starterBody(t, recipe),
    });
    return { ...v, template: t.template, recipe };
  }, [t, recipe, spicy]);
  const form = useForm<EditorValues>({ resolver: zodResolver(schema), defaultValues: defaults, mode: 'onChange' });
  const title = useWatch({ control: form.control, name: 'catalog.title' });
  const typed = idTouched ? id : slugify(title ?? '');
  const slug = test && typed ? testId(typed) : typed;
  const idOk = /^[a-z0-9][a-z0-9-]{0,79}$/.test(slug);
  const codeOk = /^([A-Z][A-Z0-9-]{0,19})?$/.test(code);
  const categories = [...new Set([...(facets.data?.categories ?? []), ...(spicy ? ['spicy'] : [])])];

  const onCreate = form.handleSubmit(
    async (values) => {
      if (!idOk || !codeOk) {
        toast.error('Check the id and code.');
        return;
      }
      setProblems(null);
      try {
        const snapshot = formToSnapshot(values);
        if (test) snapshot.catalog = { ...snapshot.catalog, title: testTitle(snapshot.catalog.title) };
        const item = await create.mutateAsync({
          id: slug,
          code: code || null,
          pillar: recipe.pillar,
          kind: recipe.kind,
          snapshot,
        });
        toast.success(`Created ${item.id} as a draft`);
        await navigate({ to: '/content/$id', params: { id: item.id }, search: { tab: 'content' } });
      } catch (e) {
        if (e instanceof ApiError && e.code === 'INVALID_CONTENT' && Array.isArray(e.details))
          setProblems(e.details as string[]);
        else toast.error(errorMessage(e));
      }
    },
    (errors) => {
      setTab(errors.catalog ? 'catalog' : 'content');
      toast.error('Some fields need attention before creating.');
    },
  );

  return (
    <Form {...form}>
      <PageHeader
        title={title || 'New item'}
        meta={<Badge variant="outline">{t.name}</Badge>}
        description={`${PILLAR_LABEL[recipe.pillar]} · ${KIND_LABEL[recipe.kind] ?? recipe.kind}${spicy ? ' · Spicy' : ''}. It starts as a draft; a clinician approves it before it reaches the app.`}
        actions={
          <>
            <Button variant="ghost" onClick={() => void navigate({ search: {} })}>
              <ArrowLeftIcon />
              Change template
            </Button>
            <Button onClick={() => void onCreate()} disabled={create.isPending}>
              Create draft
            </Button>
          </>
        }
      />
      {recipe.caveat && (
        <Alert>
          <AlertTitle>Before you enter it</AlertTitle>
          <AlertDescription>{recipe.caveat}</AlertDescription>
        </Alert>
      )}
      <label className="flex items-start gap-3 rounded-lg border p-3 text-sm">
        <Switch checked={test} onCheckedChange={setTest} aria-label="Test entry" />
        <span>
          <span className="font-medium">Test entry</span>
          <span className="block text-muted-foreground">
            {test
              ? `Saved as “${testTitle(title || 'Title')}” with the id ${slug || 'test-…'}. Remove every test item in one step from Content before launch.`
              : 'A real item: no TEST mark.'}
          </span>
        </span>
      </label>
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
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <Label htmlFor="new-id">Id</Label>
          <Input
            id="new-id"
            value={slug}
            aria-invalid={!!slug && !idOk}
            onChange={(e) => {
              setIdTouched(true);
              setId(e.target.value.replace(/^test-/, ''));
            }}
          />
          <p className={idOk || !slug ? 'text-xs text-muted-foreground' : 'text-xs text-destructive'}>
            {idOk || !slug ? 'The slug the app links to. It never changes.' : 'Lowercase letters, digits and dashes.'}
          </p>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="new-code">Code</Label>
          <Input
            id="new-code"
            value={code}
            placeholder="Q-1-01"
            aria-invalid={!codeOk}
            onChange={(e) => setCode(e.target.value.trim())}
          />
          <p className={codeOk ? 'text-xs text-muted-foreground' : 'text-xs text-destructive'}>
            {codeOk ? 'Optional, like Q-1-01.' : 'Like Q-1-01, or leave empty.'}
          </p>
        </div>
      </div>
      <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
        <TabsList aria-label="New item sections">
          <TabsTrigger value="catalog">Catalog</TabsTrigger>
          <TabsTrigger value="content">Content</TabsTrigger>
        </TabsList>
        <TabsContent value="catalog" className="mt-2">
          <CatalogTab
            categories={categories}
            kind={recipe.kind}
            pillar={recipe.pillar}
            templateMode
            lockedSub={recipeCatalog(recipe, spicy).sub as string | undefined}
          />
        </TabsContent>
        <TabsContent value="content" className="mt-2">
          {limits.data && (
            <TemplateForm spec={limits.data} template={t} pillar={recipe.pillar} live={null} readOnly={false} />
          )}
        </TabsContent>
      </Tabs>
    </Form>
  );
}
