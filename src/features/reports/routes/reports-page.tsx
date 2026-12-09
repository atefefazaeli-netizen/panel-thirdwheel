import { getRouteApi, Link } from '@tanstack/react-router';
import { ExternalLinkIcon, XIcon } from 'lucide-react';
import { DataTable, DrawerPreview, ErrorState, PageHeader, type FacetedFilterConfig } from '@/components/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cleanSearch } from '@/lib/search';
import { useReport, useReports, useReportSummary } from '../api/queries';
import { REPORT_REASONS, REPORT_STATUSES, REPORT_TARGETS, type ReportStatus } from '../api/types';
import { reportColumns } from '../components/report-columns';
import { ReportDetailView } from '../components/report-detail';
import { REASON_LABEL, STATUS_LABEL, TARGET_LABEL } from '../lib/labels';
import type { ReportsSearch } from '../schemas/reports';

const route = getRouteApi('/_app/reports/');

export function ReportsPage() {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const page = search.page ?? 1;
  const limit = search.limit ?? 20;
  const tab = search.status ?? 'open';
  const { report: openReport, status: _status, ...rest } = search;
  const list = useReports({ ...rest, status: tab === 'all' ? undefined : tab, page, limit });
  const summary = useReportSummary();
  const selected = useReport(openReport ?? null);

  const set = (patch: Partial<ReportsSearch>, resetPage = true) =>
    navigate({
      search: (prev) => cleanSearch({ ...prev, ...(resetPage ? { page: undefined } : {}), ...patch }),
      replace: true,
    });

  const one = <K extends keyof ReportsSearch>(key: K) => (search[key] === undefined ? [] : [String(search[key])]);
  const filters: FacetedFilterConfig[] = [
    {
      id: 'reason',
      title: 'Reason',
      value: one('reason'),
      onChange: (v) => set({ reason: v[0] as ReportsSearch['reason'] }),
      options: REPORT_REASONS.map((r) => ({ value: r, label: REASON_LABEL[r] })),
    },
    {
      id: 'target',
      title: 'What',
      value: one('target'),
      onChange: (v) => set({ target: v[0] as ReportsSearch['target'] }),
      options: REPORT_TARGETS.map((t) => ({ value: t, label: TARGET_LABEL[t] })),
    },
    {
      id: 'ai',
      title: 'From',
      value: one('ai'),
      onChange: (v) => set({ ai: v[0] === undefined ? undefined : v[0] === 'true' }),
      options: [
        { value: 'true', label: 'AI' },
        { value: 'false', label: 'Partner' },
      ],
    },
  ];
  const s = summary.data;
  const count = (st: ReportStatus) => (s ? ` (${s[st]})` : '');
  const people: [keyof ReportsSearch, string][] = [
    ['reportedUserId', 'Reported person'],
    ['reporterId', 'Reporter'],
  ];

  return (
    <>
      <PageHeader
        title="Reports"
        description="What people reported from the app: a partner’s words or Third Ear’s. The queue never shows the reported text; open a report to read it. Every view is in the audit log."
      />
      {summary.error && <ErrorState error={summary.error} onRetry={() => void summary.refetch()} />}
      <Tabs
        value={tab}
        onValueChange={(v) => set({ status: v === 'open' ? undefined : (v as ReportsSearch['status']) })}
      >
        <TabsList aria-label="Status">
          {REPORT_STATUSES.map((st) => (
            <TabsTrigger key={st} value={st}>
              {STATUS_LABEL[st]}
              {count(st)}
            </TabsTrigger>
          ))}
          <TabsTrigger value="all">All</TabsTrigger>
        </TabsList>
      </Tabs>
      {people.some(([k]) => search[k]) && (
        <div className="flex flex-wrap items-center gap-2">
          {people.map(([k, label]) =>
            search[k] ? (
              <Badge key={k} variant="secondary" className="gap-1 font-mono">
                {label} {String(search[k])}
                <button
                  type="button"
                  onClick={() => set({ [k]: undefined })}
                  aria-label={`Clear the ${label.toLowerCase()} filter`}
                  className="hover:text-foreground"
                >
                  <XIcon className="size-3" />
                </button>
              </Badge>
            ) : null,
          )}
        </div>
      )}
      <DataTable
        id="reports"
        label="Reports"
        columns={reportColumns}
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
        onRowClick={(r) => set({ report: r.id }, false)}
        toolbar={{
          filters,
          extra: (
            <>
              <div className="flex items-center gap-1.5">
                <Label htmlFor="reports-from" className="text-xs font-normal text-muted-foreground">
                  From
                </Label>
                <Input
                  id="reports-from"
                  type="date"
                  value={search.from ?? ''}
                  onChange={(e) => set({ from: e.target.value || undefined })}
                  className="h-8 w-[9.5rem]"
                />
              </div>
              <div className="flex items-center gap-1.5">
                <Label htmlFor="reports-to" className="text-xs font-normal text-muted-foreground">
                  To
                </Label>
                <Input
                  id="reports-to"
                  type="date"
                  value={search.to ?? ''}
                  onChange={(e) => set({ to: e.target.value || undefined })}
                  className="h-8 w-[9.5rem]"
                />
              </div>
            </>
          ),
          onReset: () =>
            navigate({ search: (prev) => cleanSearch({ limit: prev.limit, status: prev.status }), replace: true }),
        }}
        empty={{
          title: 'No reports here',
          description: tab === 'open' ? 'Nothing waiting. New reports land in Open.' : 'Nothing matches these filters.',
        }}
      />
      <DrawerPreview
        open={!!openReport}
        onOpenChange={(o) => !o && set({ report: undefined }, false)}
        title={
          selected.data ? `${REASON_LABEL[selected.data.reason]} · ${TARGET_LABEL[selected.data.target]}` : 'Report'
        }
        footer={
          openReport && (
            <Button variant="outline" asChild>
              <Link to="/reports/$id" params={{ id: openReport }}>
                <ExternalLinkIcon />
                Open as a page
              </Link>
            </Button>
          )
        }
      >
        {selected.error ? (
          <ErrorState error={selected.error} />
        ) : selected.data ? (
          <ReportDetailView report={selected.data} />
        ) : (
          <Skeleton className="h-64" />
        )}
      </DrawerPreview>
    </>
  );
}
