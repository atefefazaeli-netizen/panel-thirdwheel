import { useQueryClient } from '@tanstack/react-query';
import { FlaskConicalIcon } from 'lucide-react';
import * as React from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { errorMessage } from '@/lib/api';
import { useCan } from '@/stores/session';
import { contentApi } from '../api/content-api';
import { contentKeys } from '../api/queries';
import type { ContentSummary } from '../api/types';
import { isTestItem, looksLikeTest, planFor, TEST_ID_PREFIX, TEST_TITLE_PREFIX, type Plan } from '../lib/test-items';

interface Row {
  item: ContentSummary;
  plan: Plan;
  result?: string;
  ok?: boolean;
}

const CONFIRM = 'REMOVE';

const PLAN_LABEL: Record<Plan, string> = {
  unpublish: 'Unpublish (hidden from the app)',
  discard: 'Discard its draft (never published)',
  nothing: 'Already hidden',
  skip: 'Not touched: it carries only one test mark (or is seeded content). Check it by hand.',
};

/** Every content item marked as a test entry ("TEST · " title or "test-" id), all pages. */
async function loadTestItems(): Promise<ContentSummary[]> {
  const out: ContentSummary[] = [];
  for (const q of ['TEST', TEST_ID_PREFIX]) {
    for (let page = 1; page <= 20; page++) {
      const r = await contentApi.list({ q, page, limit: 100 });
      out.push(...r.items);
      if (page >= r.meta.totalPages) break;
    }
  }
  const seen = new Set<string>();
  return out.filter((i) => (isTestItem(i) || looksLikeTest(i)) && !seen.has(i.id) && seen.add(i.id));
}

/**
 * Before launch: take every test item down in one step. Lists them first; nothing happens until you
 * type REMOVE. One write per item with its revision (each is in the audit log), so an item someone
 * changed meanwhile is reported, not overwritten. Nothing is deleted: unpublished items stay in the
 * history and can be restored.
 */
export function RemoveTestItems() {
  const canUnpublish = useCan('content.unpublish');
  const canEdit = useCan('content.edit');
  const qc = useQueryClient();
  const [open, setOpen] = React.useState(false);
  const [rows, setRows] = React.useState<Row[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [typed, setTyped] = React.useState('');
  const [running, setRunning] = React.useState(false);
  if (!canUnpublish) return null;

  const start = async () => {
    setOpen(true);
    setRows(null);
    setError(null);
    setTyped('');
    try {
      setRows((await loadTestItems()).map((item) => ({ item, plan: planFor(item) })));
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const run = async () => {
    if (!rows) return;
    setRunning(true);
    const next = [...rows];
    for (const [i, r] of next.entries()) {
      if (r.plan === 'nothing' || r.plan === 'skip' || r.ok) continue;
      if (r.plan === 'discard' && !canEdit) {
        next[i] = { ...r, ok: false, result: 'Needs the content edit permission' };
        continue;
      }
      try {
        if (r.plan === 'unpublish') await contentApi.unpublish(r.item.id, r.item.rev);
        else await contentApi.discardDraft(r.item.id, r.item.rev);
        next[i] = { ...r, ok: true, result: r.plan === 'unpublish' ? 'Unpublished' : 'Draft discarded' };
      } catch (e) {
        next[i] = { ...r, ok: false, result: errorMessage(e) };
      }
      setRows([...next]);
    }
    setRunning(false);
    void qc.invalidateQueries({ queryKey: contentKeys.all });
  };

  const todo = rows?.filter((r) => (r.plan === 'unpublish' || r.plan === 'discard') && !r.ok).length ?? 0;
  const done = rows?.some((r) => r.result) ?? false;

  return (
    <>
      <Button variant="outline" onClick={() => void start()}>
        <FlaskConicalIcon />
        Remove test items
      </Button>
      <Dialog open={open} onOpenChange={(o) => !running && setOpen(o)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Remove test items</DialogTitle>
            <DialogDescription>
              Only items whose id starts with “{TEST_ID_PREFIX}” and whose title starts with “{TEST_TITLE_PREFIX.trim()}
              ”. Live ones are unpublished (hidden from the app, can be restored); drafts never published are discarded.
              Nothing is deleted from the database, and real content is never touched.
            </DialogDescription>
          </DialogHeader>
          {error && <p className="text-sm text-destructive">{error}</p>}
          {!rows && !error && <p className="text-sm text-muted-foreground">Looking for test items…</p>}
          {rows && rows.length === 0 && <p className="text-sm">No test items found.</p>}
          {rows && rows.length > 0 && (
            <ul className="flex max-h-80 flex-col gap-1 overflow-y-auto text-sm" aria-label="Test items">
              {rows.map((r) => (
                <li key={r.item.id} className="flex flex-wrap justify-between gap-2 rounded border px-2 py-1">
                  <span className="font-medium">{r.item.title}</span>
                  <span
                    className={r.ok === false ? 'text-destructive' : r.ok ? 'text-success' : 'text-muted-foreground'}
                  >
                    {r.result ?? PLAN_LABEL[r.plan]}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {rows && todo > 0 && !done && (
            <div className="flex flex-col gap-1">
              <Label htmlFor="remove-confirm">
                Type {CONFIRM} to take {todo === 1 ? 'it' : `these ${todo}`} down:
              </Label>
              <Input id="remove-confirm" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
            </div>
          )}
          <DialogFooter>
            <Button variant="ghost" disabled={running} onClick={() => setOpen(false)}>
              {done ? 'Close' : 'Cancel'}
            </Button>
            {rows && todo > 0 && (
              <Button variant="destructive" disabled={running || typed.trim() !== CONFIRM} onClick={() => void run()}>
                {done ? 'Try the rest again' : `Remove ${todo}`}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
