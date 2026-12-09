import type { NavBadges } from '@/components/shared';
import { useAdminStats } from '@/features/dashboard/api/queries';
import { useReportSummary } from '@/features/reports/api/queries';
import { useCan } from '@/stores/session';

/** Counts next to sidebar items, from admin/stats and admin/reports/summary (refreshed every minute). */
export function useNavBadges(): NavBadges {
  const s = useAdminStats().data;
  // admin/stats has no report counts; the summary is only asked for by people who can open Reports.
  const reports = useReportSummary(useCan('reports.read')).data;
  return {
    review: s?.content?.inReview,
    safety: s?.safety?.openHigh,
    reports: reports?.open,
    support: s?.support?.open,
  };
}
