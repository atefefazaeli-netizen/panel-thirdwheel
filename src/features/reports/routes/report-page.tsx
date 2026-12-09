import { getRouteApi } from '@tanstack/react-router';
import { ErrorState, PageHeader, StatusBadge } from '@/components/shared';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useReport } from '../api/queries';
import { ReportDetailView } from '../components/report-detail';
import { REASON_LABEL, TARGET_LABEL } from '../lib/labels';

const route = getRouteApi('/_app/reports/$id');

/** /reports/<reportId>: one report as a page (the drawer's "Open as a page"). */
export function ReportPage() {
  const { id } = route.useParams();
  const report = useReport(id);
  if (report.error)
    return <ErrorState error={report.error} title="Could not load this report" onRetry={() => void report.refetch()} />;
  if (!report.data) return <Skeleton className="h-96" />;
  return (
    <>
      <PageHeader
        title={`${REASON_LABEL[report.data.reason]} · ${TARGET_LABEL[report.data.target]}`}
        meta={<StatusBadge status={report.data.status} />}
      />
      <Card className="max-w-3xl">
        <CardContent>
          <ReportDetailView report={report.data} />
        </CardContent>
      </Card>
    </>
  );
}
