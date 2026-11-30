import { EyeIcon, History, RotateCcwIcon } from 'lucide-react';
import * as React from 'react';
import { toast } from 'sonner';
import { Can, ConfirmDialog, DrawerPreview, ErrorState, StatusBadge } from '@/components/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { errorMessage } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { useRevertWebsite, useWebsiteVersion, useWebsiteVersions } from '../api/queries';
import type {
  WebsiteAdmin,
  WebsiteContent,
  WebsiteDocument,
  WebsiteKey,
  WebsiteRefresh,
  WebsiteVersion,
} from '../api/types';
import { previewViewOf } from '../lib/labels';
import { PreviewFrame } from './preview-frame';

type Row = Pick<WebsiteVersion, 'version' | 'kind' | 'note' | 'revertedFrom' | 'publishedByName'> & {
  publishedAt: string | null;
};

const what = (v: Row) =>
  `${v.version === 0 ? 'The content the site launched with. ' : ''}${
    v.revertedFrom === 0 ? 'Back to the launch content. ' : v.revertedFrom ? `Back to version ${v.revertedFrom}. ` : ''
  }${v.note ?? ''}`;

/** One published version, shown inside the real website. */
function VersionPreview({
  site,
  docKey,
  version,
  onClose,
}: {
  site: WebsiteAdmin;
  docKey: WebsiteKey;
  version: number;
  onClose: () => void;
}) {
  const v = useWebsiteVersion(docKey, version);
  const documents = React.useMemo(() => {
    const all = Object.fromEntries(site.documents.map((d) => [d.key, d.published])) as Record<
      WebsiteKey,
      WebsiteContent
    >;
    return v.data?.content ? { ...all, [docKey]: v.data.content } : null;
  }, [site.documents, v.data, docKey]);
  return (
    <DrawerPreview
      open
      onOpenChange={(o) => !o && onClose()}
      title={version === 0 ? 'Launch content' : `Version ${version}`}
      description="As it was published, with today’s published content for everything else."
      size="xl"
    >
      {v.error ? (
        <ErrorState error={v.error} onRetry={() => void v.refetch()} />
      ) : !documents ? (
        <Skeleton className="h-96" />
      ) : (
        <PreviewFrame siteUrl={site.siteUrl} view={previewViewOf(docKey)} documents={documents} />
      )}
    </DrawerPreview>
  );
}

/** Published versions of one document: look at any of them, or publish an earlier one again. */
export function HistoryCard({
  site,
  doc,
  page,
  onPage,
  onReverted,
}: {
  site: WebsiteAdmin;
  doc: WebsiteDocument;
  page: number;
  onPage: (page: number) => void;
  onReverted: (refresh: WebsiteRefresh) => void;
}) {
  const versions = useWebsiteVersions(doc.key, page);
  const revert = useRevertWebsite();
  const [viewing, setViewing] = React.useState<number | null>(null);
  const [target, setTarget] = React.useState<Row | null>(null);
  const [note, setNote] = React.useState('');
  const live = doc.publishedVersion;
  const total = versions.data?.meta.totalPages ?? 1;
  const rows: Row[] = [
    ...(versions.data?.items ?? []),
    // The launch content closes the list on its last page.
    ...(versions.data && page >= total
      ? [
          {
            version: 0,
            kind: 'publish' as const,
            note: null,
            revertedFrom: null,
            publishedByName: null,
            publishedAt: null,
          },
        ]
      : []),
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <History className="size-4" aria-hidden />
          Published versions
        </CardTitle>
        <CardDescription>
          Going back publishes an earlier version again as a new version. Nothing is ever erased from this list.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {versions.error ? (
          <ErrorState error={versions.error} onRetry={() => void versions.refetch()} />
        ) : !versions.data ? (
          <Skeleton className="h-32" />
        ) : (
          <>
            <Table aria-label="Published versions">
              <TableHeader>
                <TableRow>
                  <TableHead>Version</TableHead>
                  <TableHead>Published</TableHead>
                  <TableHead>By</TableHead>
                  <TableHead>Note</TableHead>
                  <TableHead className="w-56" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((v) => (
                  <TableRow key={v.version}>
                    <TableCell className="font-medium">
                      {v.version === 0 ? 'Launch' : `v${v.version}`}{' '}
                      {v.version === live && <StatusBadge status="live" label="Live" />}
                    </TableCell>
                    <TableCell>{v.publishedAt ? formatDateTime(v.publishedAt) : 'Built into the site'}</TableCell>
                    <TableCell>{v.publishedByName ?? ''}</TableCell>
                    <TableCell className="max-w-72 truncate text-muted-foreground">{what(v)}</TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-2">
                        {site.siteUrl && (
                          <Button variant="ghost" size="sm" onClick={() => setViewing(v.version)}>
                            <EyeIcon /> View
                          </Button>
                        )}
                        {v.version !== live && (
                          <Can perm="website.publish">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setNote('');
                                setTarget(v);
                              }}
                            >
                              <RotateCcwIcon /> Go back to this
                            </Button>
                          </Can>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {total > 1 && (
              <div className="mt-3 flex items-center justify-end gap-2 text-sm">
                <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
                  Newer
                </Button>
                <span>
                  Page {page} of {total}
                </span>
                <Button variant="outline" size="sm" disabled={page >= total} onClick={() => onPage(page + 1)}>
                  Older
                </Button>
              </div>
            )}
          </>
        )}
      </CardContent>
      {viewing !== null && (
        <VersionPreview site={site} docKey={doc.key} version={viewing} onClose={() => setViewing(null)} />
      )}
      {target && (
        <ConfirmDialog
          open
          onOpenChange={(o) => !o && setTarget(null)}
          title={target.version === 0 ? 'Go back to the launch content?' : `Go back to version ${target.version}?`}
          description={`It is published again as version ${live + 1} and the website shows it within a few minutes.${
            doc.changed.length ? ' Your unpublished draft is dropped.' : ''
          }`}
          confirmLabel="Publish it again"
          cancelLabel={live === 0 ? 'Keep the launch content' : `Keep version ${live}`}
          destructive
          onConfirm={async () => {
            try {
              const out = await revert.mutateAsync({
                key: doc.key,
                version: target.version,
                expectedRev: doc.rev,
                note: note.trim() || undefined,
              });
              toast.success(
                `${target.version === 0 ? 'The launch content' : `Version ${target.version}`} is live again as version ${out.document.publishedVersion}`,
              );
              onReverted(out.refresh);
            } catch (e) {
              toast.error(errorMessage(e));
              throw e;
            }
          }}
        >
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium">Note (optional)</span>
            <Textarea value={note} maxLength={site.limits.noteMax} rows={2} onChange={(e) => setNote(e.target.value)} />
          </label>
        </ConfirmDialog>
      )}
    </Card>
  );
}
