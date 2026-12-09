// Mock user reports (SAFE-02). The panel stores the full detail; the list handler strips the
// snapshot and the reporter's note, as the API does. All text here is made up for the mock.
import type {
  ReportDetail,
  ReportOutcome,
  ReportReason,
  ReportStatus,
  ReportTarget,
} from '@/features/reports/api/types';
import { daysAgo, oid } from '../utils';
import { staffId } from './staff';
import { uid } from './users';

export interface ReportsState {
  reports: ReportDetail[];
}

const DAY = 864e5;
export const SNAPSHOT_RETENTION_DAYS = 90;
export const RECORD_RETENTION_DAYS = 365;
export const isResolved = (s: ReportStatus) => s === 'actioned' || s === 'dismissed' || s === 'closed';
export const retentionFor = (resolvedAt: string | null) => ({
  snapshotPurgesAt: resolvedAt ? new Date(Date.parse(resolvedAt) + SNAPSHOT_RETENTION_DAYS * DAY).toISOString() : null,
  recordDeletedAt: resolvedAt ? new Date(Date.parse(resolvedAt) + RECORD_RETENTION_DAYS * DAY).toISOString() : null,
});

type Row = [
  reporter: string,
  reported: string | null,
  target: ReportTarget,
  reason: ReportReason,
  status: ReportStatus,
  outcome: ReportOutcome | null,
  ai: boolean,
  verified: boolean,
  daysAgo: number,
  text: string | null,
  context: string | null,
  note: string | null,
];

export function seedReports(emailOf: (userId: string) => string | null): ReportsState {
  const dana = { by: `staff:${staffId('safety')}`, byName: 'Dana Fares' };
  const rows: Row[] = [
    [
      'sara',
      'alex',
      'wish',
      'abusive',
      'open',
      null,
      false,
      true,
      0.2,
      'Sample wish text for the mock.',
      'Small wish',
      'Sample reporter note.',
    ],
    [
      'lena',
      null,
      'ai_reply',
      'harmful_advice',
      'open',
      null,
      true,
      false,
      0.5,
      'Sample Third Ear reply the reporter pasted.',
      'Third Ear talk',
      null,
    ],
    [
      'priya',
      'dev',
      'weekly_answer',
      'self_harm',
      'open',
      null,
      false,
      true,
      1,
      'Sample answer text.',
      'Sample question of the week',
      null,
    ],
    [
      'noor',
      'karim',
      'memory',
      'threat',
      'in_review',
      null,
      false,
      true,
      2,
      'Sample memory line.',
      'Sample memory title',
      'Sample note.',
    ],
    [
      'ella',
      'theo',
      'creation',
      'sexual',
      'open',
      null,
      true,
      true,
      3,
      'Sample AI-made question.',
      'Sample AI quiz',
      null,
    ],
    [
      'aisha',
      'ben',
      'deal_breaker',
      'hate',
      'actioned',
      'account_warned',
      false,
      true,
      10,
      'Sample deal breaker.',
      null,
      null,
    ],
    [
      'sofia',
      'luca',
      'session_answer',
      'spam',
      'dismissed',
      null,
      false,
      true,
      20,
      'Sample quiz answer.',
      'Sample quiz question',
      null,
    ],
    ['hana', 'yusuf', 'partner_profile', 'other', 'closed', 'other', false, true, 200, null, null, null],
  ];
  const reports = rows.map(
    (
      [reporter, reported, target, reason, status, outcome, ai, verified, ago, text, context, note],
      i,
    ): ReportDetail => {
      const createdAt = daysAgo(ago);
      const reporterId = uid(reporter);
      const reportedUserId = reported ? uid(reported) : null;
      const history: ReportDetail['history'] = [
        {
          at: createdAt,
          by: `user:${reporterId}`,
          byName: null,
          action: 'filed',
          from: null,
          to: 'open',
          outcome: null,
        },
      ];
      const at = (d: number) => daysAgo(Math.max(0, ago - d));
      if (status === 'in_review')
        history.push({ at: at(0.1), ...dana, action: 'status', from: 'open', to: 'in_review', outcome: null });
      if (status === 'actioned' || (status === 'closed' && outcome))
        history.push({ at: at(1), ...dana, action: 'status', from: 'open', to: 'actioned', outcome });
      if (status === 'dismissed')
        history.push({ at: at(1), ...dana, action: 'status', from: 'open', to: 'dismissed', outcome: null });
      if (status === 'closed')
        history.push({ at: at(2), ...dana, action: 'status', from: 'actioned', to: 'closed', outcome: null });
      const resolvedAt = isResolved(status) ? at(1) : null;
      return {
        id: oid(`report:${i}`),
        target,
        reason,
        status,
        outcome,
        ai,
        verified,
        reporterId,
        reportedUserId,
        subjectDeleted: false,
        createdAt,
        updatedAt: history[history.length - 1]!.at,
        resolvedAt,
        version: history.length,
        reporterEmail: emailOf(reporterId),
        reportedEmail: reportedUserId ? emailOf(reportedUserId) : null,
        snapshot: text ? { text, context, note } : null,
        snapshotPurged: !text,
        aiMeta: ai
          ? target === 'ai_reply'
            ? { source: 'third_ear', mode: 'chat', model: 'mock-model', promptVersion: 'third-ear-v3' }
            : { source: 'creation', mode: null, model: 'mock-model', promptVersion: 'create-v2' }
          : null,
        history,
        staffNotes:
          status === 'in_review'
            ? [{ id: oid(`rnote:${i}`), ...dana, text: 'Looking at the context now.', at: at(0.1) }]
            : [],
        retention: retentionFor(resolvedAt),
      };
    },
  );
  return { reports };
}
