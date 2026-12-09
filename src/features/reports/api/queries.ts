import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isApiError } from '@/lib/api';
import { reportsApi } from './reports-api';
import type { ReportDetail, ReportQuery, ReportStatusChange } from './types';

export const reportKeys = {
  all: ['reports'] as const,
  lists: () => [...reportKeys.all, 'list'] as const,
  list: (q: ReportQuery) => [...reportKeys.lists(), q] as const,
  report: (id: string) => [...reportKeys.all, 'report', id] as const,
  summary: () => [...reportKeys.all, 'summary'] as const,
};

export const useReports = (q: ReportQuery) =>
  useQuery({ queryKey: reportKeys.list(q), queryFn: () => reportsApi.list(q), placeholderData: keepPreviousData });
export const useReport = (id: string | null) =>
  useQuery({ queryKey: reportKeys.report(id ?? ''), queryFn: () => reportsApi.get(id!), enabled: !!id });
/** Also feeds the nav badge, so it refreshes every minute like admin/stats. */
export const useReportSummary = (enabled = true) =>
  useQuery({ queryKey: reportKeys.summary(), queryFn: reportsApi.summary, enabled, refetchInterval: 60_000 });

function useReportWrite<V extends { id: string }>(fn: (v: V) => Promise<ReportDetail>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    // 409 REPORT_STALE or INVALID_TRANSITION: nothing changed on the server; load the latest so the
    // next try sends the current version. The toast comes from the global mutation handler.
    onError: (e, v) => {
      if (isApiError(e) && e.status === 409) {
        void qc.invalidateQueries({ queryKey: reportKeys.report(v.id) });
        void qc.invalidateQueries({ queryKey: reportKeys.lists() });
        void qc.invalidateQueries({ queryKey: reportKeys.summary() });
      }
    },
    onSuccess: (report) => {
      qc.setQueryData(reportKeys.report(report.id), report);
      void qc.invalidateQueries({ queryKey: reportKeys.lists() });
      void qc.invalidateQueries({ queryKey: reportKeys.summary() });
    },
  });
}

export const useSetReportStatus = () =>
  useReportWrite((v: { id: string } & ReportStatusChange) => {
    const { id, ...body } = v;
    return reportsApi.setStatus(id, body);
  });
export const useAddReportNote = () =>
  useReportWrite((v: { id: string; text: string }) => reportsApi.addNote(v.id, v.text));
