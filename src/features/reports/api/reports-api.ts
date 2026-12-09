import { api, normalizePage, type Paginated } from '@/lib/api';
import type { ReportDetail, ReportListItem, ReportQuery, ReportStatusChange, ReportSummary } from './types';

const r = (id: string) => `admin/reports/${encodeURIComponent(id)}`;

export const reportsApi = {
  list: async (q: ReportQuery): Promise<Paginated<ReportListItem>> =>
    normalizePage(await api.get('admin/reports', { query: { ...q } })),
  get: (id: string) => api.get<ReportDetail>(r(id)),
  summary: () => api.get<ReportSummary>('admin/reports/summary'),
  setStatus: (id: string, body: ReportStatusChange) => api.post<ReportDetail>(`${r(id)}/status`, body),
  addNote: (id: string, text: string) => api.post<ReportDetail>(`${r(id)}/notes`, { text }),
};
