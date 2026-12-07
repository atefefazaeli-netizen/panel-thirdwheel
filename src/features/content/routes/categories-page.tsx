// Explore categories (owner, 7 Dec): data entry adds, renames, reorders, switches off and deletes the
// titled rows on Explore, per tab and scope, and sees the items in each. docs/CONTENT_ENTRY_SERVER_NEEDS.md § 23.
import { getRouteApi, Link } from '@tanstack/react-router';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
  XIcon,
} from 'lucide-react';
import * as React from 'react';
import { toast } from 'sonner';
import { Can, ConfirmDialog, EmptyState, ErrorState, PageHeader } from '@/components/shared';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { errorMessage } from '@/lib/api';
import { ApiError } from '@/lib/api/errors';
import { useCan } from '@/stores/session';
import { useQueryClient } from '@tanstack/react-query';
import { contentApi } from '../api/content-api';
import {
  contentKeys,
  useCategories,
  useContentList,
  useCreateCategory,
  useDeleteCategory,
  useOrderCategories,
  useUpdateCategory,
} from '../api/queries';
import { ContentStateBadge } from '../components/content-state-badge';
import {
  ALL_WORLDS,
  CATEGORY_NAME_MAX,
  categoryIdsOf,
  categoryNameProblem,
  categoryStatus,
  SCOPES,
  scopeLabel,
  scopeOf,
  TAB_NAME,
  type ExploreCategory,
} from '../lib/categories';
import { TABS, type Tab } from '../lib/entry';
import { contentState } from '../lib/labels';

const route = getRouteApi('/_app/content/categories');

/** Takes one category off an item: saves the item's draft without it (it goes live on approval). */
async function unlinkCategory(itemId: string, categoryId: string) {
  const item = await contentApi.get(itemId);
  const snap = item.draft?.snapshot ?? item.live;
  if (!snap) throw new Error('This item has no content to change.');
  const ids = categoryIdsOf(snap.catalog).filter((x) => x !== categoryId);
  const { categories: _c, ...catalog } = snap.catalog as Record<string, unknown>;
  return contentApi.saveDraft(
    itemId,
    { ...snap, catalog: { ...catalog, ...(ids.length ? { categories: ids } : {}) } as typeof snap.catalog },
    item.rev,
  );
}

export function CategoriesPage() {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const tab: Tab = search.tab ?? 'quiz';
  const scope = search.scope && scopeOf(tab, search.scope) ? search.scope : ALL_WORLDS;
  const list = useCategories();
  const all = list.data ?? [];
  const rows = all.filter((c) => c.tab === tab && c.scope === scope).sort((a, b) => a.order - b.order);
  const count = (sc: string) => all.filter((c) => c.tab === tab && c.scope === sc).length;
  const set = (patch: { tab?: Tab; scope?: string }) =>
    navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true });

  return (
    <>
      <PageHeader
        title="Categories"
        description="The titled rows on Explore. Each tab has its own categories for every world, and All worlds for when no world is selected. Link each item to them in New item (step 3) or on its Catalog tab. A category with nothing live to show is left out of the app."
      />
      <Tabs value={tab} onValueChange={(v) => set({ tab: v as Tab, scope: ALL_WORLDS })}>
        <TabsList aria-label="Tab">
          {TABS.map((t) => (
            <TabsTrigger key={t} value={t}>
              {TAB_NAME[t]}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="cat-scope">World</Label>
          <NativeSelect id="cat-scope" value={scope} onChange={(e) => set({ scope: e.target.value })}>
            {SCOPES[tab].map((s) => (
              <NativeSelectOption key={s.id} value={s.id}>
                {s.label} ({count(s.id)}){s.tile ? '' : ', never shows'}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <Can perm="content.edit">
          <AddCategory tab={tab} scope={scope} all={all} disabled={!list.isSuccess} />
        </Can>
      </div>
      {!scopeOf(tab, scope)?.tile && (
        <p className="text-sm text-muted-foreground">
          {scopeLabel(tab, scope)} items never show in a category, not even in All worlds.
        </p>
      )}
      {scopeOf(tab, scope)?.note && <p className="text-sm text-muted-foreground">{scopeOf(tab, scope)!.note}</p>}
      {list.isPending ? (
        <Skeleton className="h-40 w-full" />
      ) : list.error ? (
        list.error instanceof ApiError && list.error.status === 404 ? (
          <Alert>
            <AlertTitle>Categories wait for the server</AlertTitle>
            <AlertDescription>
              This server doesn’t have Explore categories yet. They work once the server update is deployed.
            </AlertDescription>
          </Alert>
        ) : (
          <ErrorState error={list.error} onRetry={() => void list.refetch()} />
        )
      ) : rows.length === 0 ? (
        <EmptyState
          title={`No ${TAB_NAME[tab]} categories in ${scopeLabel(tab, scope)}`}
          description="Add one above."
        />
      ) : (
        <CategoryTable rows={rows} all={all} tab={tab} scope={scope} />
      )}
    </>
  );
}

function AddCategory({
  tab,
  scope,
  all,
  disabled,
}: {
  tab: Tab;
  scope: string;
  all: ExploreCategory[];
  disabled: boolean;
}) {
  const [name, setName] = React.useState('');
  const [tried, setTried] = React.useState(false);
  const create = useCreateCategory();
  const problem = categoryNameProblem(name, tab, scope, all);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (problem) return;
    try {
      const c = await create.mutateAsync({ tab, scope, name: name.trim() });
      toast.success(`Added “${c.name}” to ${TAB_NAME[tab]} › ${scopeLabel(tab, scope)}`);
      setName('');
      setTried(false);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };
  return (
    <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-1.5" noValidate>
      <Label htmlFor="cat-new">New category in {scopeLabel(tab, scope)}</Label>
      <div className="flex gap-2">
        <Input
          id="cat-new"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Guess my answer"
          className="w-64"
          aria-invalid={tried && !!problem}
          aria-describedby="cat-new-hint"
        />
        <Button type="submit" disabled={disabled || create.isPending}>
          <PlusIcon />
          Add category
        </Button>
      </div>
      <p id="cat-new-hint" className={`text-xs ${tried && problem ? 'text-destructive' : 'text-muted-foreground'}`}>
        {tried && problem ? problem : `${name.trim().length}/${CATEGORY_NAME_MAX} characters.`}
      </p>
    </form>
  );
}

function CategoryTable({
  rows,
  all,
  tab,
  scope,
}: {
  rows: ExploreCategory[];
  all: ExploreCategory[];
  tab: Tab;
  scope: string;
}) {
  const canEdit = useCan('content.edit');
  const order = useOrderCategories();
  const [openId, setOpenId] = React.useState<string | null>(null);
  const move = async (i: number, by: -1 | 1) => {
    const ids = rows.map((r) => r.id);
    const [x] = ids.splice(i, 1);
    ids.splice(i + by, 0, x!);
    try {
      await order.mutateAsync({ tab, scope, ids });
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };
  return (
    <Table aria-label={`${TAB_NAME[tab]} › ${scopeLabel(tab, scope)} categories`}>
      <TableHeader>
        <TableRow>
          <TableHead className="w-12">#</TableHead>
          <TableHead>Category</TableHead>
          <TableHead className="w-24 text-right">Items</TableHead>
          <TableHead>In the app</TableHead>
          <TableHead className="w-24">Active</TableHead>
          {canEdit && <TableHead className="w-48 text-right">Change</TableHead>}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((c, i) => (
          <React.Fragment key={c.id}>
            <TableRow data-testid={`category-${c.id}`}>
              <TableCell className="text-muted-foreground tabular-nums">{i + 1}</TableCell>
              <TableCell>
                <button
                  type="button"
                  className="inline-flex items-center gap-1 font-medium hover:underline"
                  aria-expanded={openId === c.id}
                  aria-label={`${openId === c.id ? 'Hide' : 'Show'} the items in ${c.name}`}
                  onClick={() => setOpenId(openId === c.id ? null : c.id)}
                >
                  {openId === c.id ? <ChevronDownIcon className="size-4" /> : <ChevronRightIcon className="size-4" />}
                  {c.name}
                </button>
              </TableCell>
              <TableCell className="text-right tabular-nums">{c.itemCount}</TableCell>
              <TableCell>
                {categoryStatus(c) ? (
                  <Badge variant="outline" className="text-muted-foreground">
                    {categoryStatus(c)}
                  </Badge>
                ) : (
                  <Badge variant="secondary">Shows ({c.liveCount} live)</Badge>
                )}
              </TableCell>
              <TableCell>
                <ActiveSwitch category={c} disabled={!canEdit} />
              </TableCell>
              {canEdit && (
                <TableCell>
                  <div className="flex justify-end gap-1">
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Move ${c.name} up`}
                      disabled={i === 0 || order.isPending}
                      onClick={() => void move(i, -1)}
                    >
                      <ArrowUpIcon />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Move ${c.name} down`}
                      disabled={i === rows.length - 1 || order.isPending}
                      onClick={() => void move(i, 1)}
                    >
                      <ArrowDownIcon />
                    </Button>
                    <RenameCategory category={c} all={all} />
                    <DeleteCategory category={c} />
                  </div>
                </TableCell>
              )}
            </TableRow>
            {openId === c.id && (
              <TableRow>
                <TableCell colSpan={canEdit ? 6 : 5} className="bg-muted/30">
                  <CategoryItems category={c} canEdit={canEdit} />
                </TableCell>
              </TableRow>
            )}
          </React.Fragment>
        ))}
      </TableBody>
    </Table>
  );
}

function ActiveSwitch({ category: c, disabled }: { category: ExploreCategory; disabled: boolean }) {
  const update = useUpdateCategory();
  return (
    <Switch
      checked={c.active}
      disabled={disabled || update.isPending}
      aria-label={`${c.name} active`}
      onCheckedChange={(active) =>
        update.mutateAsync({ id: c.id, active }).then(
          () => toast.success(active ? `“${c.name}” is on` : `“${c.name}” is switched off: hidden in the app`),
          (err: unknown) => toast.error(errorMessage(err)),
        )
      }
    />
  );
}

function RenameCategory({ category: c, all }: { category: ExploreCategory; all: ExploreCategory[] }) {
  const [open, setOpen] = React.useState(false);
  const [name, setName] = React.useState(c.name);
  const update = useUpdateCategory();
  const problem = categoryNameProblem(name, c.tab, c.scope, all, c.id);
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(o) => (setOpen(o), o && setName(c.name))}
      title={`Rename “${c.name}”`}
      description="The new name shows in the app at once, on every item linked to it."
      confirmLabel="Rename"
      confirmDisabled={!!problem || name.trim() === c.name}
      onConfirm={() =>
        update.mutateAsync({ id: c.id, name: name.trim() }).then(
          () => toast.success(`Renamed to “${name.trim()}”`),
          (err: unknown) => {
            toast.error(errorMessage(err));
            throw err;
          },
        )
      }
      trigger={
        <Button size="icon" variant="ghost" aria-label={`Rename ${c.name}`}>
          <PencilIcon />
        </Button>
      }
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`rename-${c.id}`}>Name</Label>
        <Input id={`rename-${c.id}`} value={name} onChange={(e) => setName(e.target.value)} />
        <p className={`text-xs ${problem ? 'text-destructive' : 'text-muted-foreground'}`}>
          {problem ?? `${name.trim().length}/${CATEGORY_NAME_MAX} characters.`}
        </p>
      </div>
    </ConfirmDialog>
  );
}

function DeleteCategory({ category: c }: { category: ExploreCategory }) {
  const del = useDeleteCategory();
  const update = useUpdateCategory();
  if (c.itemCount > 0)
    return (
      <ConfirmDialog
        title={`“${c.name}” has ${c.itemCount} item${c.itemCount === 1 ? '' : 's'}`}
        description="Only an empty category can be deleted. Remove its items first (open it to see them), or switch it off: it then stays here and is hidden in the app. A live item counts until its draft without this category is approved."
        confirmLabel={c.active ? 'Switch it off' : 'Keep it'}
        onConfirm={() =>
          c.active
            ? update.mutateAsync({ id: c.id, active: false }).then(
                () => toast.success(`“${c.name}” is switched off: hidden in the app`),
                (err: unknown) => {
                  toast.error(errorMessage(err));
                  throw err;
                },
              )
            : undefined
        }
        trigger={
          <Button size="icon" variant="ghost" aria-label={`Delete ${c.name}`}>
            <Trash2Icon />
          </Button>
        }
      />
    );
  return (
    <ConfirmDialog
      destructive
      title={`Delete “${c.name}”?`}
      description="It has no items. It is removed from this list and from the app. This can’t be undone: add it again to get it back."
      confirmLabel="Delete category"
      cancelLabel="Keep it"
      onConfirm={() =>
        del.mutateAsync(c.id).then(
          () => toast.success(`Deleted “${c.name}”`),
          (err: unknown) => {
            toast.error(errorMessage(err));
            throw err;
          },
        )
      }
      trigger={
        <Button size="icon" variant="ghost" aria-label={`Delete ${c.name}`}>
          <Trash2Icon />
        </Button>
      }
    />
  );
}

function CategoryItems({ category: c, canEdit }: { category: ExploreCategory; canEdit: boolean }) {
  const list = useContentList({ categoryId: c.id, page: 1, limit: 100 });
  const qc = useQueryClient();
  const [busy, setBusy] = React.useState<string | null>(null);
  const remove = async (id: string, title: string) => {
    setBusy(id);
    try {
      await unlinkCategory(id, c.id);
      void qc.invalidateQueries({ queryKey: contentKeys.all });
      toast.success(
        `Took “${title}” out of ${c.name}. The change is a draft until it is approved: until then the app still shows it here and the category can’t be deleted.`,
      );
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };
  if (list.isPending) return <Skeleton className="h-16 w-full" />;
  if (list.error) return <ErrorState error={list.error} onRetry={() => void list.refetch()} />;
  const items = list.data.items;
  if (!items.length)
    return (
      <p className="text-sm text-muted-foreground">
        No items yet. Link one in New item (step 3) or on its Catalog tab.
      </p>
    );
  return (
    <ul aria-label={`Items in ${c.name}`} className="flex flex-col gap-1">
      {items.map((r) => (
        <li key={r.id} className="flex items-center gap-2 text-sm">
          <span className="w-20 font-mono text-xs text-muted-foreground">{r.code ?? 'New'}</span>
          <Link to="/content/$id" params={{ id: r.id }} className="font-medium hover:underline">
            {r.title}
          </Link>
          <ContentStateBadge state={contentState(r)} version={r.liveVersion} />
          {r.categories?.[0] === c.id && <Badge variant="outline">Main</Badge>}
          {canEdit && (
            <Button
              size="sm"
              variant="ghost"
              className="ml-auto h-7"
              disabled={busy === r.id}
              aria-label={`Remove ${r.title} from ${c.name}`}
              onClick={() => void remove(r.id, r.title)}
            >
              <XIcon />
              Remove
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
}
