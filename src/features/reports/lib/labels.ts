import type { ReportOutcome, ReportReason, ReportStatus, ReportTarget } from '../api/types';

export const TARGET_LABEL: Record<ReportTarget, string> = {
  session_answer: 'Quiz or game answer',
  memory: 'Memory',
  wish: 'Small wish',
  deal_breaker: 'Deal breaker',
  weekly_answer: 'Question of the week answer',
  creation: 'AI-made quiz or game',
  shelf_game: 'Shelf game',
  league_result: 'League result',
  partner_profile: 'Partner profile',
  ai_reply: 'Third Ear reply',
};

export const REASON_LABEL: Record<ReportReason, string> = {
  abusive: 'Abusive or bullying',
  sexual: 'Sexual',
  hate: 'Hate',
  threat: 'Threat',
  self_harm: 'Self-harm',
  harmful_advice: 'Harmful advice',
  spam: 'Spam',
  other: 'Other',
};

export const OUTCOME_LABEL: Record<ReportOutcome, string> = {
  content_removed: 'Content removed',
  account_warned: 'Account warned',
  account_suspended: 'Account suspended',
  couple_unlinked: 'Couple unlinked',
  ai_review: 'Sent for AI review',
  other: 'Other',
};

export const STATUS_LABEL: Record<ReportStatus, string> = {
  open: 'Open',
  in_review: 'In review',
  actioned: 'Actioned',
  dismissed: 'Dismissed',
  closed: 'Closed',
};

/** Button copy for each move. */
export const MOVE_LABEL: Record<ReportStatus, string> = {
  open: 'Open',
  in_review: 'Start review',
  actioned: 'Action',
  dismissed: 'Dismiss',
  closed: 'Close',
};

export const UNVERIFIED_AI = 'Text not matched in the chat';
export const STALE_COPY = 'Someone changed this report. Reload it and try again.';
