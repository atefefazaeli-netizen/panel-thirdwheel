import { CheckCircle2Icon, XIcon } from 'lucide-react';
import * as React from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { errorMessage } from '@/lib/api';
import { BULK_MAX, contentApi } from '../api/content-api';
import type { ContentBulkResult, ContentBulkRow, ContentSummary } from '../api/types';
import { runBulk } from '../lib/bulk';
import { KIND_LABEL } from '../lib/labels';
import { BulkResults } from './bulk-results';
import { HeldBadge, LimitBlocksBadge } from './review-status';

/** A held row nobody ticked: not sent, and said so (the server would refuse it with 409 HELD_CONTENT). */
const notConfirmed = (id: string): ContentBulkRow => ({
  id,
  ok: false,
  code: 'HELD_CONTENT',
  message: 'not sent: it matches held content, tick its confirmation to approve it',
});

/**
 * QC 24 B4 (owner, 12 Dec): approve the drafts picked in the review queue in one request. Each goes
 * live as its next version at the revision the queue listed (a draft changed since is refused). A
 * held draft needs its own tick here, one per item; without it that item is not approved.
 */
export function BulkApprovePanel({
  rows,
  onDone,
  onClear,
}: {
  rows: ContentSummary[];
  /** After a run: the ids approved (the queue drops them from the selection and refreshes). */
  onDone: (approved: string[]) => void;
  onClear: () => void;
}) {
  const [acks, setAcks] = React.useState<Set<string>>(new Set());
  const [note, setNote] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [result, setResult] = React.useState<{ result: ContentBulkResult; rows: ContentSummary[] } | null>(null);
  const ready = rows.filter((r) => !r.held || acks.has(r.id));
  const waiting = rows.filter((r) => r.held && !acks.has(r.id));

  const tick = (id: string, on: boolean) => {
    const next = new Set(acks);
    if (on) next.add(id);
    else next.delete(id);
    setAcks(next);
  };

  const run = async () => {
    setBusy(true);
    try {
      const sent = await runBulk(
        ready.map((r) => ({ id: r.id, expectedRev: r.rev, ...(r.held ? { acknowledgeHeld: true } : {}) })),
        BULK_MAX,
        (part) => contentApi.bulkApprove(part, note.trim() || undefined),
        (i) =>
          contentApi.approve(i.id, i.expectedRev, {
            note: note.trim() || undefined,
            acknowledgeHeld: i.acknowledgeHeld,
          }),
      );
      const results = [...sent.results, ...waiting.map((r) => notConfirmed(r.id))];
      const done = results.filter((r) => r.ok).length;
      setResult({ result: { results, done, refused: results.length - done }, rows });
      if (done) toast.success(`${done} approved and published`);
      if (results.length - done) toast.error(`${results.length - done} not approved: see the list`);
      onDone(results.filter((r) => r.ok).map((r) => r.id));
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const label = (id: string) => {
    const r = (result?.rows ?? rows).find((x) => x.id === id);
    return r ? `${r.code ?? r.id} · ${r.title}` : id;
  };

  return (
    <Card className="gap-3" aria-label="Approve selected">
      <CardHeader className="flex flex-row items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <CardTitle className="text-base">Approve {rows.length} selected</CardTitle>
          <CardDescription>
            Each draft goes live as its next version, exactly as listed here (one changed since is refused). Held
            content needs your own confirmation, one tick per item.
          </CardDescription>
        </div>
        <Button variant="ghost" size="sm" onClick={onClear}>
          <XIcon />
          Clear selection
        </Button>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {rows.length > 0 && (
          <ul className="flex max-h-72 flex-col gap-2 overflow-y-auto" aria-label="Selected drafts">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-col gap-1 rounded-md border px-3 py-2">
                <span className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-mono text-xs">{r.code ?? r.id}</span>
                  <span className="font-medium">{r.title}</span>
                  <span className="text-xs text-muted-foreground">{KIND_LABEL[r.kind] ?? r.kind}</span>
                  {r.held && <HeldBadge />}
                  {(r.limitBlocks ?? 0) > 0 && <LimitBlocksBadge count={r.limitBlocks ?? 0} className="text-[10px]" />}
                </span>
                {r.held && (
                  <label className="flex items-start gap-2 text-sm">
                    <Checkbox
                      checked={acks.has(r.id)}
                      onCheckedChange={(c) => tick(r.id, c === true)}
                      aria-label={`I checked ${r.code ?? r.id} against the held list and approve it anyway`}
                    />
                    I checked this against the held list and approve it anyway
                  </label>
                )}
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="bulk-approve-note">Note (optional, saved with every version)</Label>
          <Textarea
            id="bulk-approve-note"
            rows={2}
            maxLength={2000}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            className="bg-success text-success-foreground hover:bg-success/90"
            disabled={busy || ready.length === 0}
            onClick={() => void run()}
          >
            <CheckCircle2Icon />
            {busy ? 'Approving…' : `Approve and publish ${ready.length}`}
          </Button>
          {waiting.length > 0 && (
            <span className="text-xs text-warning">
              {waiting.length} held {waiting.length === 1 ? 'item waits' : 'items wait'} for{' '}
              {waiting.length === 1 ? 'its' : 'their'} tick and won’t be approved without it.
            </span>
          )}
        </div>
        {result && <BulkResults result={result.result} label={label} done="Approved and published" />}
      </CardContent>
    </Card>
  );
}
