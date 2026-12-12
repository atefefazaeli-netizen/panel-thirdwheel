import { getRouteApi, Link } from '@tanstack/react-router';
import { FileJsonIcon, PlusIcon, SendIcon } from 'lucide-react';
import * as React from 'react';
import { toast } from 'sonner';
import { Can, DataTable, PageHeader, type FacetedFilterConfig } from '@/components/shared';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { errorMessage } from '@/lib/api';
import { cleanSearch } from '@/lib/search';
import { useQueryClient } from '@tanstack/react-query';
import { BULK_MAX, contentApi } from '../api/content-api';
import { contentKeys, useCategories, useContentFacets, useContentList } from '../api/queries';
import { lineOf } from '../lib/categories';
import {
  LIST_STATES,
  ONLY_VALUES,
  type ContentBulkResult,
  type ContentPillar,
  type ContentSummary,
} from '../api/types';
import { BulkResultsDialog } from '../components/bulk-results';
import { runBulk, submittable } from '../lib/bulk';
import { contentColumns } from '../components/content-columns';
import { DeleteItems } from '../components/delete-items';
import { RecipeOrderDialog } from '../components/recipe-order-dialog';
import { RemoveTestItems } from '../components/remove-test-items';
import { categoryLabel, ONLY_LABEL, PILLAR_LABEL, STATE_LABEL } from '../lib/labels';
import type { ContentSearch } from '../schemas/search';

const route = getRouteApi('/_app/content/');

export function ContentListPage() {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const qc = useQueryClient();
  const page = search.page ?? 1;
  const limit = search.limit ?? 20;
  const { needsReview, ...rest } = search;
  const list = useContentList({
    ...rest,
    ...(needsReview === undefined ? {} : { needsReview: needsReview ? 'true' : 'false' }),
    page,
    limit,
  });
  const facets = useContentFacets();
  const cats = useCategories();

  const set = (patch: Partial<ContentSearch>, resetPage = true) =>
    navigate({
      search: (prev) => cleanSearch({ ...prev, ...(resetPage ? { page: undefined } : {}), ...patch }),
      replace: true,
    });

  const filters: FacetedFilterConfig[] = [
    {
      id: 'state',
      title: 'State',
      value: search.state ? [search.state] : [],
      onChange: (v) => set({ state: v[0] as ContentSearch['state'] }),
      options: LIST_STATES.map((s) => ({ value: s, label: STATE_LABEL[s] })),
    },
    {
      id: 'category',
      title: 'Category',
      value: search.category ? [search.category] : [],
      onChange: (v) => set({ category: v[0] }),
      options: (facets.data?.categories ?? []).map((c) => ({ value: c, label: categoryLabel(c) })),
    },
    {
      id: 'categoryId',
      title: 'Explore category',
      value: search.categoryId ? [search.categoryId] : [],
      onChange: (v) => set({ categoryId: v[0] }),
      options: (cats.data ?? []).map((c) => ({ value: c.id, label: lineOf(c) })),
    },
    {
      id: 'type',
      title: 'Type',
      value: search.type ? [search.type] : [],
      onChange: (v) => set({ type: v[0] }),
      options: (facets.data?.types ?? []).map((t) => ({ value: t, label: t })),
    },
    {
      id: 'needsReview',
      title: 'Clinical review',
      value: search.needsReview === undefined ? [] : [String(search.needsReview)],
      onChange: (v) => set({ needsReview: v[0] === undefined ? undefined : v[0] === 'true' }),
      options: [
        { value: 'true', label: 'Needs clinical review' },
        { value: 'false', label: 'No review flags' },
      ],
    },
    {
      id: 'only',
      title: 'Only',
      value: search.only ? [search.only] : [],
      onChange: (v) => set({ only: v[0] as ContentSearch['only'] }),
      options: ONLY_VALUES.map((o) => ({ value: o, label: ONLY_LABEL[o]! })),
    },
  ];

  // QC 24 B4: one bulk request (the rate limit refused one call per item); each row's answer shows.
  const [submitted, setSubmitted] = React.useState<{ result: ContentBulkResult; rows: ContentSummary[] } | null>(null);
  const submitMany = async (rows: ContentSummary[], clear: () => void) => {
    const ready = submittable(rows);
    if (ready.length === 0) {
      toast.info('None of the selected items has a draft to submit.');
      return;
    }
    try {
      const result = await runBulk(
        ready.map((r) => ({ id: r.id, expectedRev: r.rev })),
        BULK_MAX,
        (part) => contentApi.bulkSubmit(part),
        (i) => contentApi.submit(i.id, i.expectedRev),
      );
      clear();
      setSubmitted({ result, rows: ready });
      if (result.refused) toast.error(`${result.refused} could not be submitted`);
      if (result.done) toast.success(`${result.done} sent for review`);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      void qc.invalidateQueries({ queryKey: contentKeys.all });
    }
  };

  return (
    <>
      <PageHeader
        title="Content"
        description="Release 1 quizzes, games and Do cards. Every change is a draft until a content reviewer approves it. Seeded content is not a clinician sign-off: filter Clinical review to see what still needs one."
        actions={
          <>
            <RemoveTestItems />
            <RecipeOrderDialog />
            <Can perm="content.edit">
              <Button variant="outline" asChild>
                <Link to="/content/import">
                  <FileJsonIcon />
                  Import
                </Link>
              </Button>
              <Button asChild>
                <Link to="/content/new">
                  <PlusIcon />
                  New item
                </Link>
              </Button>
            </Can>
          </>
        }
        meta={
          <>
            <Button variant="link" size="sm" asChild>
              <Link to="/content/limits">Limits report</Link>
            </Button>
            <Button variant="link" size="sm" asChild>
              <Link to="/content/categories">Categories</Link>
            </Button>
            <Button variant="link" size="sm" onClick={() => set({ q: 'TEST' })}>
              Test items
            </Button>
          </>
        }
      />
      <Tabs
        value={search.pillar ?? 'all'}
        onValueChange={(v) => set({ pillar: v === 'all' ? undefined : (v as ContentPillar) })}
      >
        <TabsList aria-label="Pillar">
          <TabsTrigger value="all">All</TabsTrigger>
          {(['quiz', 'play', 'do'] as const).map((p) => (
            <TabsTrigger key={p} value={p}>
              {PILLAR_LABEL[p]}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      <DataTable
        id="content"
        label="Content items"
        columns={contentColumns}
        data={list.data?.items}
        getRowId={(r) => r.id}
        page={page}
        pageSize={limit}
        total={list.data?.meta.total ?? 0}
        onPageChange={(p) => set({ page: p }, false)}
        onPageSizeChange={(l) => set({ limit: l })}
        loading={list.isPending}
        fetching={list.isFetching}
        error={list.error}
        onRetry={() => void list.refetch()}
        onRowClick={(r) => void navigate({ to: '/content/$id', params: { id: r.id } })}
        initialColumnVisibility={{ type: false, updatedAt: false }}
        selectable
        batchActions={({ rows, clear }) => (
          <>
            <Can perm="content.submit">
              <Button size="sm" variant="outline" className="h-8" onClick={() => void submitMany(rows, clear)}>
                <SendIcon />
                Submit drafts for review
              </Button>
            </Can>
            <DeleteItems rows={rows} clear={clear} />
          </>
        )}
        toolbar={{
          search: {
            value: search.q ?? '',
            onChange: (q) => set({ q: q || undefined }),
            placeholder: 'Search title, id or code',
            label: 'Search content',
          },
          filters,
          onReset: () =>
            navigate({ search: (prev) => cleanSearch({ pillar: prev.pillar, limit: prev.limit }), replace: true }),
        }}
        empty={{ title: 'No content matches', description: 'Try another search, pillar or filter.' }}
      />
      <BulkResultsDialog
        title="Submitted for review"
        result={submitted?.result ?? null}
        label={(id) => {
          const r = submitted?.rows.find((x) => x.id === id);
          return r ? `${r.code ?? r.id} · ${r.title}` : id;
        }}
        done="Sent for review"
        onClose={() => setSubmitted(null)}
      />
    </>
  );
}
