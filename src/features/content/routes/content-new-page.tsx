import { zodResolver } from '@hookform/resolvers/zod';
import { getRouteApi, Link } from '@tanstack/react-router';
import { ArrowLeftIcon } from 'lucide-react';
import * as React from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';
import { EmptyState, ErrorState, PageHeader } from '@/components/shared';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Form } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ApiError, errorMessage } from '@/lib/api';
import { useContentFacets, useContentLimits, useCreateContent } from '../api/queries';
import { CatalogTab } from '../components/catalog-tab';
import { TemplateForm } from '../components/template-form';
import {
  boardTemplates,
  createRecipe,
  hasSkinChoice,
  MODE_LABEL,
  ROW_LABEL,
  starterBody,
  templateOf,
  type CreateRecipe,
  type TemplateLimits,
  type TemplateRow,
} from '../lib/limits';
import { KIND_LABEL, PILLAR_LABEL } from '../lib/labels';
import { editorSchema, formToSnapshot, snapshotToForm, type EditorValues } from '../schemas/editor';
import { slugify } from '../schemas/new-item';

const route = getRouteApi('/_app/content/new');
const ROWS: TemplateRow[] = ['quiz', 'games', 'play', 'do'];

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
  return <TemplatePicker templates={boardTemplates(limits.data)} picked={t?.template} />;
}

function TemplatePicker({ templates, picked }: { templates: TemplateLimits[]; picked?: string }) {
  const navigate = route.useNavigate();
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="New content item"
        description="Pick its template first. The form then shows only that template’s fields, with its counts and rules. Content that fits no template can’t be created."
        actions={
          <Button variant="ghost" asChild>
            <Link to="/content">
              <ArrowLeftIcon />
              Back to content
            </Link>
          </Button>
        }
      />
      {templates.length === 0 && <EmptyState title="No templates" description="The API sent no templates." />}
      {ROWS.map((row) => {
        const list = templates.filter((x) => x.row === row);
        if (!list.length) return null;
        return (
          <section key={row} className="flex flex-col gap-3" aria-label={`${ROW_LABEL[row]} templates`}>
            <h2 className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">{ROW_LABEL[row]}</h2>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {list.map((t) => {
                const made = createRecipe(t);
                const can = 'recipe' in made;
                return (
                  <Card key={t.template} className={picked === t.template ? 'ring-2 ring-primary' : undefined}>
                    <CardHeader>
                      <CardTitle className="text-base">{t.name}</CardTitle>
                      <CardDescription>{t.appliesTo}</CardDescription>
                    </CardHeader>
                    <CardContent className="flex flex-col gap-2 text-xs text-muted-foreground">
                      <p>{t.modes.map((m) => MODE_LABEL[m]).join(' · ')}</p>
                      <div className="flex flex-wrap gap-1">
                        <Badge variant="outline">{t.type}</Badge>
                        <Badge variant="outline">
                          {t.spicy === 'only'
                            ? 'Spicy only'
                            : t.spicy === 'never'
                              ? 'No spicy version'
                              : 'Light or Spicy'}
                        </Badge>
                        {t.fields.length > 0 && (
                          <Badge variant="outline">
                            {t.fields.length} {t.fields.length === 1 ? 'rule' : 'rules'}
                          </Badge>
                        )}
                      </div>
                      {!can && <p>{made.reason}</p>}
                    </CardContent>
                    <CardFooter className="mt-auto flex gap-2">
                      {can && hasSkinChoice(t) ? (
                        (['light', 'spicy'] as const).map((s) => (
                          <Button
                            key={s}
                            size="sm"
                            variant={s === 'light' ? 'default' : 'outline'}
                            aria-label={`${t.name}: ${s === 'light' ? 'Light' : 'Spicy'}`}
                            onClick={() => void navigate({ search: { template: t.template, skin: s } })}
                          >
                            {s === 'light' ? 'Light' : 'Spicy'}
                          </Button>
                        ))
                      ) : (
                        <Button
                          size="sm"
                          disabled={!can}
                          aria-label={`Use ${t.name}`}
                          onClick={() => void navigate({ search: { template: t.template } })}
                        >
                          Use this template
                        </Button>
                      )}
                    </CardFooter>
                  </Card>
                );
              })}
            </div>
          </section>
        );
      })}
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
        ...(recipe.catalog ?? {}),
        ...(spicy ? { only: 'spicy' } : {}),
      },
      body: starterBody(t, recipe),
    });
    return { ...v, template: t.template, recipe };
  }, [t, recipe, spicy]);
  const form = useForm<EditorValues>({ resolver: zodResolver(schema), defaultValues: defaults, mode: 'onChange' });
  const title = useWatch({ control: form.control, name: 'catalog.title' });
  const slug = idTouched ? id : slugify(title ?? '');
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
        const item = await create.mutateAsync({
          id: slug,
          code: code || null,
          pillar: recipe.pillar,
          kind: recipe.kind,
          snapshot: formToSnapshot(values),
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
              setId(e.target.value);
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
            lockedSub={recipe.catalog?.sub as string | undefined}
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
