// DTOs for ADMIN_API.md › Content (shapes follow the backend content module views).
import type { ItemLimits } from '../lib/limits';

export type ContentPillar = 'quiz' | 'play' | 'do';
export type DraftState = 'editing' | 'in_review' | 'changes_requested';
export type ContentListState = 'live' | DraftState | 'retired';
export type DraftSource = 'panel' | 'n8n';

export const PILLARS: readonly ContentPillar[] = ['quiz', 'play', 'do'];
export const LIST_STATES: readonly ContentListState[] = [
  'live',
  'editing',
  'in_review',
  'changes_requested',
  'retired',
];
export const WHERES = ['anywhere', 'home', 'out', 'outside', 'apart'] as const;
export type Where = (typeof WHERES)[number];
export const ONLY_VALUES = ['spicy', 'kids', 'ld', 'opt-in'] as const;
export type OnlyValue = (typeof ONLY_VALUES)[number];
/**
 * QC 24 panel A2 (owner, 12 Dec): `catalog.only` is one value or a list, and every value in the list
 * must apply. Reads both forms (old items keep one string); known values only, in ONLY_VALUES order.
 */
export const onlyList = (v: unknown): OnlyValue[] => {
  const list: unknown[] = typeof v === 'string' ? [v] : Array.isArray(v) ? v : [];
  return ONLY_VALUES.filter((o) => list.includes(o));
};
/** The stored form: none = left out, one = the string (what older apps read), several = the list. */
export const onlyStored = (v: unknown): OnlyValue | OnlyValue[] | undefined => {
  const l = onlyList(v);
  return l.length === 0 ? undefined : l.length === 1 ? l[0] : l;
};
export const hasOnly = (v: unknown, o: OnlyValue) => onlyList(v).includes(o);

export const KINDS_BY_PILLAR: Record<ContentPillar, readonly string[]> = {
  quiz: ['type-quiz', 'quiz-turn', 'quiz-deck', 'quiz-solo'],
  play: ['type-play', 'play-live', 'play-league', 'play-shelf'],
  do: ['do-home', 'do-outside', 'do-book', 'type-do'],
};

/** The Explore row (`CatalogEntry`). `id`, `kind`, `pillar` and `code` inside it are set by the server. */
export interface CatalogFields {
  title: string;
  meta?: string;
  emoji?: string;
  where?: string[];
  category?: string;
  sub?: string;
  minutes?: number;
  duration?: string;
  vibes?: string[];
  play?: string;
  /** One value or a list: every value must apply (QC 24 panel A2). */
  only?: string | string[];
  price?: number | null;
  type?: string;
  sensitive?: boolean;
  scoring?: string;
  screen?: string;
  code?: string;
  [key: string]: unknown;
}

/** A workbook card (`WbCard` without `n`; array order is the card order). */
export interface ContentCard {
  text: string;
  intro?: string;
  secondary?: 'Everyday' | 'Sensitive';
  followUp?: string;
  softCheck?: boolean;
  early?: boolean;
  pick?: string[];
  label?: string;
  scale?: { min: number; max: number; low: string; high: string };
  item?: { title: string; line?: string };
  items?: string[];
  list?: string[];
  [key: string]: unknown;
}

/** A Do step (`DoPlanStep` in the app's doSteps.ts). */
export interface DoPlanStep {
  title: string;
  body: string;
  minutes?: number;
  swapAt?: number;
  lead?: string;
  swap?: { verb: string; verbIng: string; object: string };
  [key: string]: unknown;
}

export interface ContentBody {
  intro?: string;
  cards?: ContentCard[];
  steps?: DoPlanStep[];
  deck?: Record<string, unknown> & { type?: string };
  howYouPlay?: string;
  howItPlays?: string;
  how?: string;
  safety?: string;
  need?: string[];
  followUp?: string;
  [key: string]: unknown;
}

export interface ContentSnapshot {
  catalog: CatalogFields;
  body: ContentBody;
}

export interface ContentDraft {
  snapshot: ContentSnapshot;
  state: DraftState;
  note: string | null;
  by: string;
  byEmail: string | null;
  /** Staff display name (STAFF_API.md §4: actor ids are `staff:<id>` with a name). */
  byName?: string | null;
  at: string;
  source: DraftSource;
}

/** One part no clinician has reviewed in this system ("steps", "deck", "cards.options"…). */
export interface ReviewNeed {
  part: string;
  reason: string;
}

/**
 * Seeded items: where the text comes from (ADMIN_API.md › Content › Provenance). `figma-board` =
 * a Round 4 item drawn on Figma page 1775:7 (app v2.3.0), seeded as a draft in review, never live.
 */
export type ProvenanceSource = 'release1-bundle' | 'figma-board';
export interface ContentProvenance {
  source: ProvenanceSource;
  cleared: string[];
  flagged: ReviewNeed[];
  needsReview: ReviewNeed[];
  notes: string[];
  clearedBy: {
    by: string;
    byEmail: string | null;
    byName?: string | null;
    at: string;
    version: number;
    via: string;
  } | null;
}

export interface HeldEntry {
  type: string;
  world: string;
  item: string;
  why: string;
}

export interface HeldMatch {
  reasons: { field: 'title' | 'category' | 'world' | 'sub'; value: string; held: HeldEntry }[];
}

export interface ContentItem {
  id: string;
  code: string | null;
  pillar: ContentPillar;
  kind: string;
  live: ContentSnapshot | null;
  liveVersion: number;
  livePublishedAt: string | null;
  liveApprovedBy: string | null;
  liveApprovedByEmail: string | null;
  liveApprovedByName?: string | null;
  /** Live is the seeded bundle (approver id `workbook`): not a sign-off in this system. */
  liveSeeded: boolean;
  liveApprovalLabel: string | null;
  draft: ContentDraft | null;
  retired: boolean;
  /** Send back as `expectedRev` on every write (409 CONTENT_CONFLICT when the item moved). */
  rev: number;
  provenance: ContentProvenance | null;
  needsReview: boolean;
  heldMatch: HeldMatch | null;
  /** The draft's (else live's) template and its content limits (ADMIN_API.md › Content panel limits). */
  limits?: ItemLimits;
  createdAt: string;
  updatedAt: string;
}

export interface ContentSummary {
  id: string;
  code: string | null;
  pillar: ContentPillar;
  kind: string;
  title: string;
  category: string | null;
  type: string | null;
  /** The first Shows only when value; `onlyAll` has them all. */
  only: string | null;
  /** Every Shows only when value (QC 24 panel A2). Absent until the server is deployed. */
  onlyAll?: string[];
  /** Requested from the server (1 Dec, Recipe order): absent until it is deployed. */
  sub?: string | null;
  /** catalog.order of the same snapshot as the title (Cook together). Absent until the server sends it. */
  order?: number | null;
  liveVersion: number;
  draftState: DraftState | null;
  retired: boolean;
  rev: number;
  needsReview: boolean;
  held: boolean;
  /** Content limits that would refuse approving the current draft (0 without a draft). */
  limitBlocks?: number;
  /** Explore category ids of the same snapshot as the title (owner, 7 Dec). Absent until the server sends it. */
  categories?: string[];
  updatedAt: string;
}

export interface ContentFacets {
  categories: string[];
  types: string[];
  kinds: string[];
}

export type VersionAction = 'published' | 'rolled_back' | 'seeded';

export interface ContentVersion {
  version: number;
  publishedAt: string;
  approvedBy: string;
  approvedByEmail: string | null;
  approvedByName?: string | null;
  action: VersionAction;
  note: string | null;
  by: string;
  byEmail: string | null;
  byName?: string | null;
  from: number | null;
  /** The seeded bundle (approvedBy `workbook`): not a clinician sign-off in this system. */
  seeded: boolean;
  approvalLabel: string | null;
}

export interface ContentVersionDetail extends ContentVersion {
  snapshot: ContentSnapshot;
}

export type ChangeAction =
  | 'seeded'
  | 'created'
  | 'draft_saved'
  | 'draft_discarded'
  | 'submitted'
  | 'approved'
  | 'changes_requested'
  | 'unpublished'
  | 'restored'
  | 'rolled_back'
  | 'imported'
  /** Server `561eda46`: a record that wasn't live was deleted; the entry stays under its id. */
  | 'deleted';

export interface ContentChange {
  action: ChangeAction;
  by: string;
  byEmail: string | null;
  byName?: string | null;
  note: string | null;
  at: string;
  meta: {
    version?: number;
    summary?: string[];
    state?: DraftState;
    selfApproved?: boolean;
    acknowledgedHeld?: boolean;
    clearedReview?: string[];
    restoredReview?: string[];
    /** Import moved a record that wasn't live to another tab or type (proposed with the server, 7 Dec). */
    movedFrom?: { pillar: ContentPillar; kind: string };
    /** A `deleted` entry: what was deleted. */
    deleted?: { code: string | null; pillar: ContentPillar; kind: string };
  } | null;
}

export interface ContentImportItem {
  id: string;
  code?: string | null;
  pillar: ContentPillar;
  kind: string;
  catalog: Record<string, unknown>;
  body?: Record<string, unknown>;
  /**
   * QC 24 B7 (server qc24/admin-bulk): a LIVE record may take this file's other tab or type, keeping
   * its id and code. The server unpublishes it first (content.unpublish) and the file lands as its
   * draft in review. Older servers ignore it (the row stays PILLAR_MISMATCH).
   */
  replace?: boolean;
}

export interface ContentImportItemResult {
  id: string;
  status: 'created' | 'updated' | 'rejected';
  reason?: string;
  details?: string[];
  /** Updates: the draft state the import replaces (null = no draft). */
  replacedDraft?: DraftState | null;
  /** Held-list matches. */
  held?: string[];
  /** Content limits the imported draft breaks (`field: message`); a warning, approve refuses them. */
  limits?: string[];
  /** Server, 2 Dec: the item was found by its code (`matchedCode`), not by the id sent (`askedId`). */
  matchedCode?: string;
  askedId?: string;
  /**
   * Proposed with the server (option a, 7 Dec): an existing record that isn't live took this import's
   * tab and type; these are the ones it had. A live record still answers 409 PILLAR_MISMATCH.
   */
  movedFrom?: { pillar: ContentPillar; kind: string };
  /** Rejected rows: the server's error code (PILLAR_MISMATCH: a live record of another tab or type). */
  code?: string;
  /** QC 24 B7: with `replace`, the live version the import unpublishes (dry run: would unpublish). */
  replacedLive?: number;
}

export interface ContentImportResult {
  created: string[];
  updated: string[];
  rejected: { id: string; reason: string }[];
  results: ContentImportItemResult[];
  dryRun: boolean;
}

/** QC 24 B4: one row of POST admin/content/bulk-submit or bulk-approve, in the order sent. */
export interface ContentBulkRow {
  id: string;
  ok: boolean;
  /** Done: the item's new rev, draft state and live version. */
  rev?: number;
  draftState?: DraftState | null;
  liveVersion?: number;
  /** Refused: what the single-item route would answer. */
  status?: number;
  code?: string;
  message?: string;
  details?: string[];
}

export interface ContentBulkResult {
  results: ContentBulkRow[];
  done: number;
  refused: number;
}

export interface ContentListQuery {
  pillar?: ContentPillar;
  q?: string;
  state?: ContentListState;
  category?: string;
  type?: string;
  only?: string;
  /** Exact catalog.sub (requested from the server, 1 Dec). */
  sub?: string;
  /** Items linked to this Explore category (owner, 7 Dec). */
  categoryId?: string;
  needsReview?: 'true' | 'false';
  page?: number;
  limit?: number;
}

export interface CreateContentInput {
  id: string;
  code?: string | null;
  pillar: ContentPillar;
  kind: string;
  snapshot: ContentSnapshot;
}

/**
 * GET admin/content/interests (requested 2 Dec): the app's onboarding interests, in the app's order
 * and spelling. One list for app, server and panel; the panel keeps no copy. A value is an interest
 * label ("Pottery") or, for a whole group, the group's name ("Creative").
 */
export interface InterestCatalog {
  groups: { name: string; items: string[] }[];
}
