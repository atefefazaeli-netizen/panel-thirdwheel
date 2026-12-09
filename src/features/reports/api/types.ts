// DTOs for the SAFE-02 user reports (backend/apps/api/src/modules/reports, the app repo's
// docs/release-readiness/PANEL_HANDOFF_SAFE-02.md). The list never carries reported text.

export type ReportStatus = 'open' | 'in_review' | 'actioned' | 'dismissed' | 'closed';
export type ReportTarget =
  | 'session_answer'
  | 'memory'
  | 'wish'
  | 'deal_breaker'
  | 'weekly_answer'
  | 'creation'
  | 'shelf_game'
  | 'league_result'
  | 'partner_profile'
  | 'ai_reply';
export type ReportReason = 'abusive' | 'sexual' | 'hate' | 'threat' | 'self_harm' | 'harmful_advice' | 'spam' | 'other';
export type ReportOutcome =
  'content_removed' | 'account_warned' | 'account_suspended' | 'couple_unlinked' | 'ai_review' | 'other';

export const REPORT_STATUSES: readonly ReportStatus[] = ['open', 'in_review', 'actioned', 'dismissed', 'closed'];
export const REPORT_TARGETS: readonly ReportTarget[] = [
  'session_answer',
  'memory',
  'wish',
  'deal_breaker',
  'weekly_answer',
  'creation',
  'shelf_game',
  'league_result',
  'partner_profile',
  'ai_reply',
];
export const REPORT_REASONS: readonly ReportReason[] = [
  'abusive',
  'sexual',
  'hate',
  'threat',
  'self_harm',
  'harmful_advice',
  'spam',
  'other',
];
export const REPORT_OUTCOMES: readonly ReportOutcome[] = [
  'content_removed',
  'account_warned',
  'account_suspended',
  'couple_unlinked',
  'ai_review',
  'other',
];

/** Allowed moves. Nothing reopens. */
export const NEXT_STATUS: Record<ReportStatus, readonly ReportStatus[]> = {
  open: ['in_review', 'actioned', 'dismissed'],
  in_review: ['actioned', 'dismissed'],
  actioned: ['closed'],
  dismissed: ['closed'],
  closed: [],
};

export interface ReportListItem {
  id: string;
  target: ReportTarget;
  reason: ReportReason;
  status: ReportStatus;
  outcome: ReportOutcome | null;
  /** Third Ear text or an AI-made creation. */
  ai: boolean;
  /** For AI reports: the reported text matched what the server holds. */
  verified: boolean;
  reporterId: string;
  /** Null for `ai_reply`; the maker for `creation`. */
  reportedUserId: string | null;
  subjectDeleted: boolean;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  version: number;
}

export interface ReportHistoryEntry {
  at: string;
  by: string;
  byName: string | null;
  action: string;
  from: ReportStatus | null;
  to: ReportStatus | null;
  outcome: ReportOutcome | null;
}

export interface ReportNote {
  id: string;
  by: string;
  byName: string | null;
  text: string;
  at: string;
}

export interface ReportDetail extends ReportListItem {
  reporterEmail: string | null;
  reportedEmail: string | null;
  snapshot: { text: string; context: string | null; note: string | null } | null;
  snapshotPurged: boolean;
  aiMeta: {
    source: 'third_ear' | 'creation';
    mode?: string | null;
    model?: string | null;
    promptVersion?: string | null;
  } | null;
  history: ReportHistoryEntry[];
  staffNotes: ReportNote[];
  retention: { snapshotPurgesAt: string | null; recordDeletedAt: string | null };
}

export type ReportSummary = Record<ReportStatus, number>;

export interface ReportQuery {
  status?: ReportStatus;
  target?: ReportTarget;
  reason?: ReportReason;
  ai?: boolean;
  reportedUserId?: string;
  reporterId?: string;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
}

export interface ReportStatusChange {
  status: ReportStatus;
  outcome?: ReportOutcome;
  note?: string;
  expectedVersion: number;
}
