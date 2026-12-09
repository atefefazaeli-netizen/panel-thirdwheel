// The SAFE-02 admin routes (backend reports-admin.controller.ts): list without text, summary,
// detail, status moves with expectedVersion, staff notes. Every call is audited like the API.
import { http, HttpResponse } from 'msw';
import {
  NEXT_STATUS,
  REPORT_OUTCOMES,
  REPORT_REASONS,
  REPORT_STATUSES,
  REPORT_TARGETS,
  type ReportDetail,
  type ReportListItem,
  type ReportOutcome,
  type ReportStatus,
} from '@/features/reports/api/types';
import { isResolved, retentionFor } from '../data/reports';
import { db, recordAudit } from '../db';
import { guard } from '../session';
import { apiError, badRequest, mockId, nowIso, p, paginate, readJson } from '../utils';

const find = (id: unknown) => db().reports.reports.find((r) => r.id === String(id));
const notFound = () => apiError(404, 'No report with that id', 'REPORT_NOT_FOUND');
const HEX = /^[0-9a-f]{24}$/i;

/** The list row: no snapshot, no note, no emails. */
function toListItem(r: ReportDetail): ReportListItem {
  return {
    id: r.id,
    target: r.target,
    reason: r.reason,
    status: r.status,
    outcome: r.outcome,
    ai: r.ai,
    verified: r.verified,
    reporterId: r.reporterId,
    reportedUserId: r.reportedUserId,
    subjectDeleted: r.subjectDeleted,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    resolvedAt: r.resolvedAt,
    version: r.version,
  };
}

const audit = (me: Parameters<typeof recordAudit>[0], action: string, r: ReportDetail, extra = {}) =>
  recordAudit(me, action, `report:${r.id}`, { target: r.target, reason: r.reason, status: r.status, ...extra });

export const reportsHandlers = [
  http.get(p('admin/reports/summary'), ({ request }) =>
    guard(request, 'reports.read', () => {
      const out = Object.fromEntries(REPORT_STATUSES.map((s) => [s, 0])) as Record<ReportStatus, number>;
      for (const r of db().reports.reports) out[r.status] += 1;
      return HttpResponse.json(out);
    }),
  ),

  http.get(p('admin/reports'), ({ request }) =>
    guard(request, 'reports.read', (me) => {
      const url = new URL(request.url);
      const q = url.searchParams;
      const enums: [string, readonly string[]][] = [
        ['status', REPORT_STATUSES],
        ['target', REPORT_TARGETS],
        ['reason', REPORT_REASONS],
        ['ai', ['true', 'false']],
      ];
      for (const [k, vals] of enums) {
        const v = q.get(k);
        if (v !== null && !vals.includes(v))
          return badRequest(`${k} must be one of the following values: ${vals.join(', ')}`);
      }
      for (const k of ['reportedUserId', 'reporterId']) {
        const v = q.get(k);
        if (v !== null && !HEX.test(v)) return badRequest(`${k} must be a mongodb id`);
      }
      const from = q.get('from');
      const to = q.get('to');
      const status = q.get('status');
      const rows = db()
        .reports.reports.filter((r) => {
          if (status && r.status !== status) return false;
          if (q.get('target') && r.target !== q.get('target')) return false;
          if (q.get('reason') && r.reason !== q.get('reason')) return false;
          if (q.get('ai') && String(r.ai) !== q.get('ai')) return false;
          if (q.get('reportedUserId') && r.reportedUserId !== q.get('reportedUserId')) return false;
          if (q.get('reporterId') && r.reporterId !== q.get('reporterId')) return false;
          if (from && r.createdAt < new Date(from).toISOString()) return false;
          // A date in `to` counts its whole UTC day.
          if (
            to &&
            r.createdAt >= new Date(to.length === 10 ? Date.parse(to) + 86_400_000 : Date.parse(to)).toISOString()
          )
            return false;
          return true;
        })
        // With a status the list is a queue, oldest first; without one, newest first.
        .sort((a, b) => (status ? a.createdAt.localeCompare(b.createdAt) : b.createdAt.localeCompare(a.createdAt)))
        .map(toListItem);
      const page = paginate(rows, url);
      recordAudit(me, 'reports.view', 'report:list', { count: page.items.length });
      return HttpResponse.json(page);
    }),
  ),

  http.get(p('admin/reports/:id'), ({ request, params }) =>
    guard(request, 'reports.read', (me) => {
      const r = find(params.id);
      if (!r) return notFound();
      audit(me, 'reports.view', r);
      return HttpResponse.json(r);
    }),
  ),

  http.post(p('admin/reports/:id/status'), ({ request, params }) =>
    guard(request, 'reports.act', async (me) => {
      const r = find(params.id);
      if (!r) return notFound();
      const body = await readJson<{ status?: string; outcome?: string; note?: string; expectedVersion?: number }>(
        request,
      );
      if (!REPORT_STATUSES.includes(body.status as ReportStatus)) return badRequest('status is not valid');
      if (typeof body.expectedVersion !== 'number') return badRequest('expectedVersion must be a number');
      if (body.outcome !== undefined && !REPORT_OUTCOMES.includes(body.outcome as ReportOutcome))
        return badRequest('outcome is not valid');
      if (body.note !== undefined && (typeof body.note !== 'string' || body.note.length > 2000))
        return badRequest('note: at most 2000 characters');
      if (body.expectedVersion !== r.version)
        return apiError(409, 'Someone changed this report. Reload it and try again.', 'REPORT_STALE', {
          details: { version: r.version },
        });
      const to = body.status as ReportStatus;
      if (!NEXT_STATUS[r.status].includes(to))
        return apiError(409, `A report can't move from ${r.status} to ${to}`, 'INVALID_TRANSITION', {
          details: { from: r.status, to },
        });
      if (to === 'actioned' && !body.outcome)
        return apiError(400, 'Choose the outcome when actioning a report', 'OUTCOME_REQUIRED');
      const from = r.status;
      const now = nowIso();
      const outcome = to === 'actioned' ? (body.outcome as ReportOutcome) : null;
      r.status = to;
      if (outcome) r.outcome = outcome;
      if (!r.resolvedAt && isResolved(to)) {
        r.resolvedAt = now;
        r.retention = retentionFor(now);
      }
      r.history.push({ at: now, by: me.userId, byName: me.name, action: 'status', from, to, outcome });
      if (body.note?.trim())
        r.staffNotes.push({ id: mockId('note_'), by: me.userId, byName: me.name, text: body.note.trim(), at: now });
      r.version += 1;
      r.updatedAt = now;
      audit(me, 'reports.status', r, { from, to, outcome });
      return HttpResponse.json(r);
    }),
  ),

  http.post(p('admin/reports/:id/notes'), ({ request, params }) =>
    guard(request, 'reports.act', async (me) => {
      const r = find(params.id);
      if (!r) return notFound();
      const { text } = await readJson<{ text?: string }>(request);
      if (typeof text !== 'string' || !text.trim() || text.length > 2000)
        return apiError(400, 'A note of 1 to 2000 characters', 'INVALID_NOTE');
      const now = nowIso();
      r.staffNotes.push({ id: mockId('note_'), by: me.userId, byName: me.name, text: text.trim(), at: now });
      r.version += 1;
      r.updatedAt = now;
      audit(me, 'reports.note', r);
      return HttpResponse.json(r);
    }),
  ),
];
