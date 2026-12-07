import { Trash2Icon } from 'lucide-react';
import * as React from 'react';
import { toast } from 'sonner';
import { DangerConfirmDialog } from '@/components/shared';
import { Button } from '@/components/ui/button';
import { errorMessage } from '@/lib/api';
import { useCan } from '@/stores/session';
import { useDeleteContent } from '../api/queries';
import type { ContentSummary } from '../api/types';

/** Live in the app now: approved at least once and not unpublished. Those are never deleted. */
const isLiveRow = (r: Pick<ContentSummary, 'liveVersion' | 'retired'>) => r.liveVersion > 0 && !r.retired;

/**
 * Deletes the selected items that aren't live (unpublished or never approved), one at a time.
 * Live ones are left out and said so. Proposed with the server (7 Dec): hidden until the server
 * gives the `content.delete` permission.
 */
export function DeleteItems({ rows, clear }: { rows: ContentSummary[]; clear: () => void }) {
  const can = useCan('content.delete');
  const remove = useDeleteContent();
  const [open, setOpen] = React.useState(false);
  if (!can) return null;
  const going = rows.filter((r) => !isLiveRow(r));
  const live = rows.length - going.length;

  const run = async () => {
    const failed: string[] = [];
    let done = 0;
    const id = toast.loading(`Deleting 0 of ${going.length}…`);
    for (const r of going) {
      try {
        await remove.mutateAsync({ id: r.id, rev: r.rev });
        done += 1;
      } catch (e) {
        failed.push(`${r.code ?? r.id}: ${errorMessage(e)}`);
      }
      toast.loading(`Deleting ${done + failed.length} of ${going.length}…`, { id });
    }
    toast.dismiss(id);
    clear();
    if (done) toast.success(`${done} deleted`);
    if (failed.length) toast.error(`${failed.length} not deleted. ${failed.slice(0, 3).join('; ')}`);
  };

  return (
    <>
      <Button
        size="sm"
        variant="outline"
        className="h-8 text-destructive"
        disabled={!going.length}
        title={going.length ? undefined : 'Only items that aren’t live can be deleted'}
        onClick={() => setOpen(true)}
      >
        <Trash2Icon />
        Delete {going.length ? going.length : ''} not live
      </Button>
      <DangerConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={`Delete ${going.length} ${going.length === 1 ? 'item' : 'items'}?`}
        description={
          <>
            Only items that aren’t live: unpublished or never approved.
            {live ? ` ${live} live ${live === 1 ? 'item stays' : 'items stay'}: unpublish first to delete.` : ''} They
            leave the panel and their ids and codes are free again, so an import can bring them back on any tab or type.
            Drafts go too. Change logs stay, and couples who played one keep their history. This can’t be undone.
          </>
        }
        confirmText={`delete ${going.length}`}
        inputLabel="Type to confirm:"
        confirmLabel={`Delete ${going.length}`}
        cancelLabel="Keep them"
        onConfirm={run}
      />
    </>
  );
}
