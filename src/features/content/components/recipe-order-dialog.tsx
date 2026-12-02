import { Link } from '@tanstack/react-router';
import { ArrowDownIcon, ArrowUpIcon, ListOrderedIcon } from 'lucide-react';
import * as React from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { errorMessage } from '@/lib/api';
import { useRecipeList } from '../api/queries';
import { contentState } from '../lib/labels';
import { duplicateOrders, orderGaps, serverSendsOrder, sortRecipes, type RecipeSort } from '../lib/recipe-order';
import { RECIPE_ORDER_HELP } from '../schemas/editor';
import { ContentStateBadge } from './content-state-badge';

function SortButton({ label, on, desc, onClick }: { label: string; on: boolean; desc: boolean; onClick: () => void }) {
  const Icon = desc ? ArrowDownIcon : ArrowUpIcon;
  return (
    <button
      type="button"
      className="inline-flex items-center gap-1 font-medium hover:underline"
      aria-label={`Sort by ${label.toLowerCase()}`}
      onClick={onClick}
    >
      {label}
      {on && <Icon className="size-3.5" aria-hidden />}
    </button>
  );
}

/**
 * Cook together recipes in the content team's order (catalog.order), so gaps and duplicates show.
 * The order is edited on each recipe (Catalog › Order) and goes live on approval.
 */
export function RecipeOrderDialog() {
  const [open, setOpen] = React.useState(false);
  const [by, setBy] = React.useState<RecipeSort>('order');
  const [desc, setDesc] = React.useState(false);
  const list = useRecipeList(open);
  const rows = list.data ?? [];
  const ready = list.isSuccess && serverSendsOrder(rows);
  const sorted = sortRecipes(rows, by, desc);
  const dupes = duplicateOrders(rows);
  const gaps = orderGaps(rows);
  const sortBy = (s: RecipeSort) => {
    if (s === by) setDesc(!desc);
    else {
      setBy(s);
      setDesc(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <ListOrderedIcon />
          Recipe order
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Recipe order</DialogTitle>
          <DialogDescription>
            Cook together recipes. {RECIPE_ORDER_HELP} Change a number on the recipe (Catalog › Order); it goes live on
            approval.
          </DialogDescription>
        </DialogHeader>
        {list.isPending && <p className="text-sm text-muted-foreground">Loading the recipes…</p>}
        {list.isError && <p className="text-sm text-destructive">{errorMessage(list.error)}</p>}
        {list.isSuccess && !ready && (
          <p className="rounded-md border p-3 text-sm" role="status">
            This list needs the server update that sends each recipe’s order. Until then, see the order on each recipe
            (Catalog › Order).
          </p>
        )}
        {ready && (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap gap-2 text-sm">
              <Badge variant="secondary">{rows.length} recipes</Badge>
              <Badge variant="secondary">{rows.filter((r) => r.order == null).length} without a number</Badge>
              {dupes.size > 0 && <Badge variant="destructive">Same number: {[...dupes].join(', ')}</Badge>}
              {gaps.length > 0 && <Badge variant="outline">Gaps: {gaps.join(', ')}</Badge>}
            </div>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-24">
                    <SortButton label="Order" on={by === 'order'} desc={desc} onClick={() => sortBy('order')} />
                  </TableHead>
                  <TableHead>
                    <SortButton label="Recipe" on={by === 'title'} desc={desc} onClick={() => sortBy('title')} />
                  </TableHead>
                  <TableHead className="w-32">State</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sorted.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>
                      {r.order == null ? (
                        <span className="text-muted-foreground">None</span>
                      ) : (
                        <span className={dupes.has(r.order) ? 'font-semibold text-destructive' : 'font-mono'}>
                          {r.order}
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Link
                        to="/content/$id"
                        params={{ id: r.id }}
                        search={{ tab: 'catalog' }}
                        className="hover:underline"
                        onClick={() => setOpen(false)}
                      >
                        {r.title}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <ContentStateBadge state={contentState(r)} version={r.liveVersion} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
