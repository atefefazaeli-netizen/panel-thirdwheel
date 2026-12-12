import { CheckCircle2Icon, XCircleIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { ContentBulkResult } from '../api/types';

/** What each row is called: its code and title when the list knows them. */
export type RowLabel = (id: string) => string;

/** QC 24 B4: one line per item of a bulk call: done, or refused with the server's reason. */
export function BulkResults({ result, label, done }: { result: ContentBulkResult; label: RowLabel; done: string }) {
  return (
    <ul className="flex flex-col gap-1.5 text-sm" aria-label="Results per item">
      {result.results.map((r, i) => (
        <li key={`${r.id}-${i}`} className="flex items-start gap-2">
          {r.ok ? (
            <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
          ) : (
            <XCircleIcon className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
          )}
          <span className="flex min-w-0 flex-col">
            <span className="truncate font-medium">{label(r.id)}</span>
            <span className={r.ok ? 'text-xs text-muted-foreground' : 'text-xs text-destructive'}>
              {r.ok ? done : `Not done: ${r.message ?? r.code ?? 'refused'}`}
            </span>
            {!r.ok &&
              r.details?.map((d) => (
                <span key={d} className="font-mono text-xs text-destructive">
                  {d}
                </span>
              ))}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** The results of a bulk call in a dialog (the content list's bulk submit). */
export function BulkResultsDialog({
  title,
  result,
  label,
  done,
  onClose,
}: {
  title: string;
  result: ContentBulkResult | null;
  label: RowLabel;
  done: string;
  onClose: () => void;
}) {
  return (
    <Dialog open={!!result} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{result ? `${result.done} done, ${result.refused} not done.` : ''}</DialogDescription>
        </DialogHeader>
        {result && <BulkResults result={result} label={label} done={done} />}
        <DialogFooter>
          <Button onClick={onClose}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
