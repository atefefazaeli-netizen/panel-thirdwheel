import { Link } from '@tanstack/react-router';
import { ArrowLeftIcon } from 'lucide-react';
import * as React from 'react';
import { EmptyState, ErrorState, PageHeader } from '@/components/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useContentLimits, useLimitReport } from '../api/queries';
import { templateOf } from '../lib/limits';
import { PILLAR_LABEL } from '../lib/labels';

/**
 * GET admin/content/limits/report: live content (published, not retired) that breaks its template's
 * limits. Read only: nothing is unpublished. A quiz on no board is listed under the detail page
 * (its required description).
 */
export function LimitsReportPage() {
  const report = useLimitReport();
  const limits = useContentLimits();
  const [only, setOnly] = React.useState<'all' | 'errors'>('all');
  const rows = (report.data?.items ?? []).filter((r) => only === 'all' || r.errors > 0);
  const templateName = (key: string) =>
    key === 'detail-page' ? 'No board (quiz description)' : (templateOf(limits.data, key)?.name ?? key);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Limits report"
        description="Live content that breaks its template’s limits. Nothing here is unpublished: fix the text in a draft and send it for review. Errors refuse a new approval; advice only warns."
        meta={report.data && <Badge variant="secondary">Limits {report.data.version}</Badge>}
        actions={
          <Button variant="ghost" asChild>
            <Link to="/content">
              <ArrowLeftIcon />
              Back to content
            </Link>
          </Button>
        }
      />
      <div className="flex gap-1" role="group" aria-label="Show">
        {(['all', 'errors'] as const).map((k) => (
          <Button
            key={k}
            size="sm"
            variant={only === k ? 'default' : 'outline'}
            aria-pressed={only === k}
            onClick={() => setOnly(k)}
          >
            {k === 'all'
              ? `All (${report.data?.items.length ?? 0})`
              : `With errors (${report.data?.items.filter((r) => r.errors > 0).length ?? 0})`}
          </Button>
        ))}
      </div>
      {report.error ? (
        <ErrorState error={report.error} title="Could not load the report" onRetry={() => void report.refetch()} />
      ) : !report.data ? (
        <Skeleton className="h-64 w-full" aria-busy="true" />
      ) : rows.length === 0 ? (
        <EmptyState title="Nothing to fix" description="All live content fits its template." />
      ) : (
        <Table aria-label="Live content that breaks its template">
          <TableHeader>
            <TableRow>
              <TableHead>Item</TableHead>
              <TableHead>Template</TableHead>
              <TableHead>Errors</TableHead>
              <TableHead>Advice</TableHead>
              <TableHead>What breaks</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="align-top">
                  <Link
                    to="/content/$id"
                    params={{ id: r.id }}
                    search={{ tab: 'content' }}
                    className="font-medium hover:underline"
                  >
                    {r.title}
                  </Link>
                  <p className="text-xs text-muted-foreground">
                    <span className="font-mono">{r.code ?? r.id}</span> · {PILLAR_LABEL[r.pillar]} · live v
                    {r.liveVersion}
                  </p>
                </TableCell>
                <TableCell className="align-top text-sm">{templateName(r.template)}</TableCell>
                <TableCell className="align-top">
                  {r.errors > 0 ? (
                    <Badge variant="destructive">{r.errors}</Badge>
                  ) : (
                    <span className="text-muted-foreground">0</span>
                  )}
                </TableCell>
                <TableCell className="align-top">{r.advice}</TableCell>
                <TableCell className="align-top">
                  <ul className="list-disc pl-4 text-xs">
                    {r.issues.map((line) => (
                      <li key={line} className="font-mono">
                        {line}
                      </li>
                    ))}
                  </ul>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
