// The content workflow for the mock API. A port of the backend's pure domain
// (backend/apps/api/src/modules/content/domain/content.ts) so the mock enforces the same rules,
// errors and change log as the real API. Dates are ISO strings here.
import type {
  ChangeAction,
  ContentChange,
  ContentItem,
  ContentPillar,
  ContentProvenance,
  ContentSnapshot,
  ContentVersionDetail,
  DraftSource,
  DraftState,
  HeldEntry,
  HeldMatch,
} from '@/features/content/api/types';
import {
  boardOf,
  checkLimits,
  gateLimits,
  limitLines,
  type ContentLimitsSpec,
  type GatedIssue,
  type ItemLimits,
  type LimitIssue,
} from '@/features/content/lib/limits';
import { ALL_WORLDS, categoryIdsOf, itemWorlds } from '@/features/content/lib/categories';
import interestsData from './data/content-interests.json';
import limitsSpec from './data/content-limits.json';
import provenanceData from './data/content-provenance.json';

/** The fixture of GET admin/content/interests (the server serves the app's list; dev and tests only). */
const INTEREST_VALUES: string[] = interestsData.groups.flatMap((g) => [g.name, ...g.items]);

/** The backend's content.provenance.ts (seed provenance and the held list), as JSON for the mock. */
export const SEED_PROVENANCE = provenanceData.provenance as unknown as Record<
  string,
  { source: 'release1-bundle'; cleared: string[]; needsReview: { part: string; reason: string }[]; notes: string[] }
>;
export const HELD_CONTENT = provenanceData.held as HeldEntry[];
export const SEEDED_LABEL = 'Seeded from the Release 1 bundle, not a sign-off in this system';

export const CONTENT_KINDS = [
  'quiz-turn',
  'quiz-deck',
  'quiz-solo',
  'play-league',
  'play-live',
  'play-shelf',
  'type-quiz',
  'type-play',
  'type-do',
  'do-home',
  'do-book',
  'do-outside',
] as const;
const PILLARS: ContentPillar[] = ['quiz', 'play', 'do'];
const WHERES = ['anywhere', 'home', 'out', 'outside', 'apart'];
export const ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,79}$/;
export const CODE_PATTERN = /^[A-Z][A-Z0-9-]{0,19}$/;
const LIMITS = {
  title: 120,
  text: 1000,
  minutes: 7 * 24 * 60,
  cards: 100,
  steps: 30,
  list: 30,
  depth: 8,
  bytes: 256 * 1024,
} as const;

export interface Actor {
  /** `staff:<id>` (STAFF_API.md §4), `apikey:<name>` or `workbook`. */
  id: string;
  email: string | null;
  /** Display name for views (`byName`). */
  name?: string | null;
  /** The session's permissions: the clinician gate is `content.approve`. */
  permissions: readonly string[];
}

/** Stored item: the API view without its computed fields, plus the server-only revision. */
export interface StoredItem extends Omit<
  ContentItem,
  'liveSeeded' | 'liveApprovalLabel' | 'needsReview' | 'heldMatch' | 'limits'
> {
  liveRevision: number;
}

export interface StoredVersion extends Omit<ContentVersionDetail, 'seeded' | 'approvalLabel'> {
  itemId: string;
}

/* ---------- Provenance and held content (backend domain/provenance.ts) ---------- */

export function provenanceFromSeed(id: string): ContentProvenance | null {
  const p = SEED_PROVENANCE[id];
  if (!p) return null;
  return {
    source: p.source,
    cleared: [...p.cleared],
    flagged: p.needsReview.map((n) => ({ ...n })),
    needsReview: p.needsReview.map((n) => ({ ...n })),
    notes: [...p.notes],
    clearedBy: null,
  };
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export function heldMatchOf(catalog: Record<string, unknown> | null | undefined): HeldMatch | null {
  if (!catalog) return null;
  const reasons: HeldMatch['reasons'] = [];
  const title = typeof catalog.title === 'string' ? norm(catalog.title) : '';
  for (const h of HELD_CONTENT) {
    const whole = /^all\b/i.test(h.item.trim());
    if (!whole && title && ` ${title} `.includes(` ${norm(h.item)} `))
      reasons.push({ field: 'title', value: String(catalog.title), held: h });
    if (whole)
      for (const field of ['category', 'world', 'sub'] as const) {
        const v = catalog[field];
        const keys = [
          norm(h.world),
          norm(h.world)
            .replace(/\bthe\b /g, '')
            .trim(),
        ];
        if (typeof v === 'string' && v && keys.includes(norm(v))) reasons.push({ field, value: v, held: h });
      }
  }
  return reasons.length ? { reasons } : null;
}

/** Client-controlled concurrency: 409 CONTENT_CONFLICT when the item moved since `expected`. */
export function checkRev(item: StoredItem, expected: unknown): void {
  if (typeof expected !== 'number' || !Number.isInteger(expected) || expected < 0)
    fail('VALIDATION_FAILED', 'expectedRev must be an integer not less than 0', 400);
  if (item.rev !== expected)
    fail('CONTENT_CONFLICT', 'Someone else changed this item. Reload and try again.', 409, [
      `rev: you had ${String(expected)}, the item is at ${item.rev}`,
    ]);
}

export interface StoredChange extends ContentChange {
  itemId: string;
}

export interface Transition {
  item: StoredItem;
  change: ContentChange;
  version?: StoredVersion;
  publishes?: 'published' | 'rolled_back' | 'unpublished' | 'restored';
  /** Import: the tab and type a record that wasn't live had before this import moved it. */
  movedFrom?: { pillar: ContentPillar; kind: string };
}

/** Live in the app now: approved at least once and not unpublished. */
export const isLive = (i: Pick<StoredItem, 'liveVersion' | 'retired'>) => i.liveVersion > 0 && !i.retired;

/**
 * Server `561eda46` (7 Dec): a record that isn't live (unpublished or never approved) can be deleted;
 * its id and code are free again at once. The change log keeps a `deleted` entry under the id.
 */
export function deleteItem(item: StoredItem, actor: Actor, now: string): Pick<Transition, 'change'> {
  if (isLive(item)) fail('CONTENT_LIVE', 'This item is live in the app. Unpublish it first, then delete it.', 409);
  return {
    change: entry('deleted', actor, now, null, {
      version: item.liveVersion,
      ...(item.draft ? { state: item.draft.state } : {}),
      deleted: { code: item.code, pillar: item.pillar, kind: item.kind },
    }),
  };
}

/** A snapshot of another tab or type than the item has now: the item moved on import after it went live. */
const snapshotMoved = (i: Pick<StoredItem, 'pillar' | 'kind'>, s: ContentSnapshot | null) => {
  const c = s?.catalog as Record<string, unknown> | undefined;
  return (
    !!c &&
    ((typeof c.pillar === 'string' && c.pillar !== i.pillar) || (typeof c.kind === 'string' && c.kind !== i.kind))
  );
};

export class ContentRuleError extends Error {
  readonly code: string;
  readonly status: 400 | 403 | 404 | 409;
  readonly details?: string[];
  /** CONTENT_LIMIT: the same problems as `details`, structured. */
  readonly issues?: LimitIssue[];
  constructor(code: string, message: string, status: 400 | 403 | 404 | 409, details?: string[], issues?: LimitIssue[]) {
    super(message);
    this.code = code;
    this.status = status;
    this.details = details;
    this.issues = issues;
  }
}

/* ---------- Content panel limits (backend content-limits.ts, served by GET admin/content/limits) ---------- */

/** The backend's CONTENT_LIMITS, generated from content-limits.ts (development and tests only). */
export const LIMITS_SPEC = limitsSpec as unknown as ContentLimitsSpec;

const checkSnapshot = (item: Pick<StoredItem, 'code' | 'pillar' | 'kind'>, snap: ContentSnapshot | null) =>
  snap ? checkLimits(LIMITS_SPEC, item.pillar, boardOf(item, snap), snap) : null;

/**
 * ContentItem.limits: the draft's (else live's) template and issues, each gated against live (the
 * baseline): an error live doesn't already have as badly blocks approval; advice never does.
 */
export function limitsOf(item: StoredItem): ItemLimits {
  const snap = item.draft?.snapshot ?? item.live;
  const draft = checkSnapshot(item, snap);
  if (!draft) return { template: null, issues: [], blocksApprove: false };
  const issues: GatedIssue[] = gateLimits(draft, checkSnapshot(item, item.live));
  return { template: draft.template, issues, blocksApprove: issues.some((i) => i.blocksApprove) };
}

/** GET admin/content/limits/report: live, not retired content that breaks its template. */
export function limitReportRows(items: Iterable<StoredItem>) {
  const rows = [];
  for (const i of items) {
    if (!i.live || i.retired) continue;
    const c = checkSnapshot(i, i.live);
    if (!c?.template || !c.issues.length) continue;
    rows.push({
      id: i.id,
      code: i.code,
      pillar: i.pillar,
      title: typeof i.live.catalog.title === 'string' ? i.live.catalog.title : i.id,
      template: c.template,
      liveVersion: i.liveVersion,
      errors: c.issues.filter((x) => x.severity === 'error').length,
      advice: c.issues.filter((x) => x.severity === 'advice').length,
      issues: limitLines(c.issues),
    });
  }
  return rows;
}

/** The backend's MIN_DECK_CARDS and deckSize (content.ts): the Spin wheel and Rock paper scissors are not counted. */
const MIN_DECK_CARDS = 5;
const len = (v: unknown) => (Array.isArray(v) ? v.length : 0);
function deckSize(body: unknown): number | null {
  const b = isObj(body) ? body : {};
  const d = isObj(b.deck) ? b.deck : {};
  switch (d.type) {
    case 'fill-the-blank':
    case 'swipe-to-choose':
    case 'spin-the-bottle':
      return len(b.cards);
    case 'roll-and-play':
      return Math.min(len(d.actions), len(d.topics));
    case 'date-slots':
      // Owner, 2 Dec: reels hold 4 to 8 words each (the limits check that), so the deck counts them all.
      return Array.isArray(d.reels) ? d.reels.reduce<number>((n, r) => n + len(isObj(r) ? r.words : undefined), 0) : 0;
    case 'scratch-and-do':
      return len(d.dares);
    case 'pick-a-card':
      // Owner, 2 Dec: rounds of cards; older flat decks still count their cards.
      return Array.isArray(d.rounds)
        ? d.rounds.reduce<number>((n, r) => n + len(isObj(r) ? r.cards : undefined), 0)
        : len(d.cards);
    case 'beat-the-clock':
      // Owner, 2 Dec: one round per challenge; the limits ask for at least 1, so no deck minimum here.
      return null;
    default:
      return null;
  }
}

const fail = (code: string, message: string, status: 400 | 403 | 404 | 409, details?: string[]): never => {
  throw new ContentRuleError(code, message, status, details);
};

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const textOk = (v: unknown, max: number = LIMITS.text) =>
  typeof v === 'string' && v.trim().length >= 1 && v.length <= max;

function checkStrings(v: unknown, at: string, out: string[], depth = 0): void {
  if (out.length >= 20) return;
  if (depth > LIMITS.depth) {
    out.push(`${at}: nested too deep`);
    return;
  }
  if (typeof v === 'string') {
    if (v.length > LIMITS.text) out.push(`${at}: at most ${LIMITS.text} characters`);
  } else if (Array.isArray(v)) {
    if (v.length > LIMITS.cards) out.push(`${at}: at most ${LIMITS.cards} entries`);
    v.forEach((x, i) => checkStrings(x, `${at}[${i}]`, out, depth + 1));
  } else if (isObj(v)) {
    for (const [k, x] of Object.entries(v)) checkStrings(x, `${at}.${k}`, out, depth + 1);
  } else if (v !== null && typeof v !== 'number' && typeof v !== 'boolean') {
    out.push(`${at}: not JSON`);
  }
}

export function validateSnapshot(snapshot: unknown, kind: string): string[] {
  const out: string[] = [];
  if (!isObj(snapshot)) return ['snapshot: must be an object with catalog and body'];
  const json = JSON.stringify(snapshot);
  if (new TextEncoder().encode(json).length > LIMITS.bytes) return ['snapshot: at most 256 KB'];
  const { catalog, body } = snapshot;
  if (!isObj(catalog)) out.push('catalog: must be an object');
  if (!isObj(body)) out.push('body: must be an object');
  if (out.length) return out;
  const c = catalog as Record<string, unknown>;
  const b = body as Record<string, unknown>;
  if (!textOk(c.title, LIMITS.title)) out.push(`catalog.title: 1 to ${LIMITS.title} characters`);
  if (c.meta !== undefined && (typeof c.meta !== 'string' || c.meta.length > 200))
    out.push('catalog.meta: text, at most 200 characters');
  if (
    c.where !== undefined &&
    (!Array.isArray(c.where) || !c.where.length || c.where.some((w) => !WHERES.includes(w as string)))
  ) {
    out.push(`catalog.where: one or more of ${WHERES.join(', ')}`);
  }
  if (
    c.minutes !== undefined &&
    (typeof c.minutes !== 'number' || !Number.isInteger(c.minutes) || c.minutes < 1 || c.minutes > LIMITS.minutes)
  ) {
    out.push(`catalog.minutes: a whole number from 1 to ${LIMITS.minutes}`);
  }
  // Owner, 2 Dec (requested of the server): the app's interests or whole groups, at most 12, no repeats.
  if (
    c.interests !== undefined &&
    (!Array.isArray(c.interests) ||
      c.interests.length > 12 ||
      new Set(c.interests).size !== c.interests.length ||
      !c.interests.every((x) => typeof x === 'string' && INTEREST_VALUES.includes(x)))
  ) {
    out.push("catalog.interests: up to 12 of the app's interests or interest groups");
  }
  // Owner, 7 Dec (requested of the server): the Explore categories the item is linked to, by id.
  if (
    c.categories !== undefined &&
    (!Array.isArray(c.categories) ||
      c.categories.length > 24 ||
      new Set(c.categories).size !== c.categories.length ||
      !c.categories.every((x) => typeof x === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(x)))
  ) {
    out.push('catalog.categories: up to 24 category ids, each once');
  }
  // Owner, 1 Dec (ADMIN_API.md › Content order): the content team's recipe order.
  if (
    c.order !== undefined &&
    (typeof c.order !== 'number' || !Number.isInteger(c.order) || c.order < 1 || c.order > 9999)
  ) {
    out.push('catalog.order: a whole number from 1 to 9999');
  }
  if (c.category !== undefined && !textOk(c.category, 40)) out.push('catalog.category: 1 to 40 characters');
  // Owner, 30 Nov (server content.ts COUPLE_AUDIENCES + RANK_TAGS.audience): who can see the item.
  const AUDIENCES = ['two-women', 'two-men', 'women', 'men'];
  if (c.audience !== undefined && !AUDIENCES.includes(c.audience as string))
    out.push(`catalog.audience: one of ${AUDIENCES.join(', ')}`);
  // Owner, 6 Dec (agreed with the server): the couple stages who see it, one to three, each once (three = all couples).
  const STAGES = ['0-1', '1-5', '5+'];
  if (
    c.stages !== undefined &&
    (!Array.isArray(c.stages) ||
      c.stages.length < 1 ||
      c.stages.length > 3 ||
      new Set(c.stages).size !== c.stages.length ||
      !c.stages.every((x) => STAGES.includes(x as string)))
  )
    out.push(`catalog.stages: one to three of ${STAGES.join(', ')}, each once`);
  checkStrings(c, 'catalog', out);
  if (b.cards !== undefined) {
    if (!Array.isArray(b.cards) || b.cards.length > LIMITS.cards)
      out.push(`body.cards: a list of at most ${LIMITS.cards} cards`);
    else
      b.cards.forEach(
        (card, i) =>
          !(isObj(card) && textOk(card.text)) && out.push(`body.cards[${i}].text: 1 to ${LIMITS.text} characters`),
      );
  }
  if (b.steps !== undefined) {
    if (!Array.isArray(b.steps) || b.steps.length > LIMITS.steps)
      out.push(`body.steps: a list of at most ${LIMITS.steps} steps`);
    else
      b.steps.forEach((s, i) => {
        if (!isObj(s) || !textOk(s.title, 200)) out.push(`body.steps[${i}].title: 1 to 200 characters`);
        else if (!textOk(s.body)) out.push(`body.steps[${i}].body: 1 to ${LIMITS.text} characters`);
      });
  }
  if (b.deck !== undefined && (!isObj(b.deck) || typeof b.deck.type !== 'string'))
    out.push('body.deck: an object with a `type`');
  if (
    b.need !== undefined &&
    (!Array.isArray(b.need) || b.need.length > LIMITS.list || b.need.some((x) => !textOk(x, 200)))
  )
    out.push('body.need: a list of short lines');
  for (const k of ['intro', 'howYouPlay', 'howItPlays', 'how', 'safety', 'followUp']) {
    if (b[k] !== undefined && b[k] !== null && typeof b[k] !== 'string') out.push(`body.${k}: text`);
  }
  if (kind.startsWith('type-') && !isObj(b.deck)) out.push('body.deck: required for a type item');
  if ((kind === 'quiz-turn' || kind === 'quiz-deck') && (!Array.isArray(b.cards) || !b.cards.length))
    out.push('body.cards: at least one card');
  checkStrings(b, 'body', out);
  return out.slice(0, 20);
}

/** The Explore categories that exist, by id (handlers/content.ts registers the mock db's). */
type CategoryRef = { id: string; tab: string; scope: string; name: string };
let categoryLookup: () => ReadonlyMap<string, CategoryRef> | null = () => null;
export const setCategoryLookup = (fn: () => ReadonlyMap<string, CategoryRef>) => {
  categoryLookup = fn;
};

/**
 * Port of the server's `linkProblems` (content/domain/categories.ts, app/server 1c203545): each id in
 * `catalog.categories` exists and fits the item's tab and world (or is All worlds).
 */
export function linkProblems(
  pillar: ContentPillar,
  snapshot: { catalog?: Record<string, unknown>; body?: Record<string, unknown> } | null | undefined,
  byId: ReadonlyMap<string, CategoryRef>,
): string[] {
  const catalog = snapshot?.catalog;
  const ids = categoryIdsOf(catalog);
  if (!ids.length) return [];
  const places = itemWorlds(pillar, catalog, snapshot?.body);
  const where = Object.entries(places)
    .map(([tab, worlds]) => `${tab} › ${worlds!.join(', ') || 'no world'}`)
    .join('; ');
  const out: string[] = [];
  ids.forEach((id, i) => {
    const c = byId.get(id);
    const worlds = c ? places[c.tab as ContentPillar] : undefined;
    if (!c) out.push(`catalog.categories[${i}]: no category ${id}`);
    else if (!worlds || (c.scope !== ALL_WORLDS && !worlds.includes(c.scope)))
      out.push(
        `catalog.categories[${i}]: “${c.name}” is on ${c.tab} › ${c.scope}; this item is on ${where || 'no tab'}`,
      );
  });
  return out;
}

export function checkedSnapshot(
  item: Pick<StoredItem, 'id' | 'code' | 'pillar' | 'kind'>,
  snapshot: unknown,
): ContentSnapshot {
  const problems = validateSnapshot(snapshot, item.kind);
  const byId = categoryLookup();
  if (!problems.length && byId) problems.push(...linkProblems(item.pillar, snapshot as ContentSnapshot, byId));
  if (problems.length) fail('INVALID_CONTENT', 'This content is not valid.', 400, problems);
  const s = snapshot as ContentSnapshot;
  const catalog: ContentSnapshot['catalog'] = { ...s.catalog, id: item.id, kind: item.kind, pillar: item.pillar };
  if (item.code) catalog.code = item.code;
  else delete catalog.code;
  return { catalog, body: { ...s.body } };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function listDiff(name: string, a: unknown, b: unknown): string | null {
  const x = Array.isArray(a) ? a : [];
  const y = Array.isArray(b) ? b : [];
  if (same(x, y)) return null;
  let changed = 0;
  for (let i = 0; i < Math.min(x.length, y.length); i++) if (!same(x[i], y[i])) changed++;
  const parts = [
    changed && `${changed} changed`,
    y.length > x.length && `${y.length - x.length} added`,
    x.length > y.length && `${x.length - y.length} removed`,
  ].filter(Boolean);
  return `${name}: ${parts.join(', ') || 'reordered'}`;
}

export function diffSummary(before: ContentSnapshot | null, after: ContentSnapshot): string[] {
  if (!before) return ['new'];
  const out: string[] = [];
  const keys = (a: object, b: object) => [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
  for (const k of keys(before.catalog, after.catalog))
    if (!same(before.catalog[k], after.catalog[k])) out.push(`catalog.${k}`);
  for (const k of keys(before.body, after.body)) {
    if (k === 'cards' || k === 'steps') {
      const d = listDiff(`body.${k}`, before.body[k], after.body[k]);
      if (d) out.push(d);
    } else if (!same(before.body[k], after.body[k])) out.push(`body.${k}`);
  }
  return out;
}

const isClinician = (a: Actor) => a.permissions.includes('content.approve');
const touch = (item: StoredItem, now: string, patch: Partial<StoredItem>): StoredItem => ({
  ...item,
  ...patch,
  updatedAt: now,
});
const entry = (
  action: ChangeAction,
  actor: Actor,
  now: string,
  note: string | null = null,
  meta: ContentChange['meta'] = null,
): ContentChange => ({
  action,
  by: actor.id,
  byEmail: actor.email,
  byName: actor.name ?? null,
  note,
  at: now,
  meta,
});
const cleanNote = (note: string | null | undefined) => (note && note.trim() ? note.trim() : null);

export function createItem(
  input: { id: string; code?: string | null; pillar: ContentPillar; kind: string; snapshot: unknown },
  actor: Actor,
  now: string,
  source: DraftSource = 'panel',
  state: DraftState = 'editing',
  note: string | null = null,
): Transition {
  if (!ID_PATTERN.test(input.id ?? ''))
    fail('INVALID_CONTENT', 'This content is not valid.', 400, [
      'id: lowercase letters, digits and dashes, at most 80',
    ]);
  if (input.code != null && !CODE_PATTERN.test(input.code))
    fail('INVALID_CONTENT', 'This content is not valid.', 400, ['code: like Q-1-01']);
  if (!PILLARS.includes(input.pillar))
    fail('INVALID_CONTENT', 'This content is not valid.', 400, ['pillar: quiz, play or do']);
  if (!(CONTENT_KINDS as readonly string[]).includes(input.kind))
    fail('INVALID_CONTENT', 'This content is not valid.', 400, [`kind: one of ${CONTENT_KINDS.join(', ')}`]);
  const shell: StoredItem = {
    id: input.id,
    code: input.code ?? null,
    pillar: input.pillar,
    kind: input.kind,
    live: null,
    liveVersion: 0,
    livePublishedAt: null,
    liveApprovedBy: null,
    liveApprovedByEmail: null,
    liveRevision: 0,
    draft: null,
    retired: false,
    rev: 0,
    provenance: null,
    createdAt: now,
    updatedAt: now,
  };
  const snapshot = checkedSnapshot(shell, input.snapshot);
  return {
    item: {
      ...shell,
      draft: {
        snapshot,
        state,
        note: cleanNote(note),
        by: actor.id,
        byEmail: actor.email,
        byName: actor.name ?? null,
        at: now,
        source,
      },
    },
    change: entry(source === 'n8n' || state === 'in_review' ? 'imported' : 'created', actor, now, cleanNote(note), {
      summary: ['new'],
      state,
    }),
  };
}

export function saveDraft(item: StoredItem, snapshot: unknown, actor: Actor, now: string): Transition {
  const next = checkedSnapshot(item, snapshot);
  const before = item.draft?.snapshot ?? item.live;
  return {
    item: touch(item, now, {
      draft: {
        snapshot: next,
        state: 'editing',
        note: item.draft?.note ?? null,
        by: actor.id,
        byEmail: actor.email,
        byName: actor.name ?? null,
        at: now,
        source: 'panel',
      },
    }),
    change: entry('draft_saved', actor, now, null, { summary: diffSummary(before, next), state: 'editing' }),
  };
}

export function discardDraft(item: StoredItem, actor: Actor, now: string): Transition {
  if (!item.draft) fail('NO_DRAFT', 'There is no draft.', 409);
  return { item: touch(item, now, { draft: null }), change: entry('draft_discarded', actor, now) };
}

export function submitDraft(item: StoredItem, note: string | null | undefined, actor: Actor, now: string): Transition {
  const d = item.draft ?? fail('NO_DRAFT', 'There is no draft to submit.', 409);
  if (d.state === 'in_review') fail('ALREADY_IN_REVIEW', 'This draft is already in review.', 409);
  const n = cleanNote(note);
  return {
    item: touch(item, now, { draft: { ...d, state: 'in_review', note: n ?? d.note, at: now } }),
    change: entry('submitted', actor, now, n, { state: 'in_review' }),
  };
}

export function approveDraft(
  item: StoredItem,
  note: string | null | undefined,
  actor: Actor,
  now: string,
  acknowledgeHeld = false,
  /** Seed history only: approvals that happened before the content limits existed. */
  skipLimits = false,
): Transition {
  if (!isClinician(actor)) fail('CLINICIAN_ONLY', 'Only a clinician can approve content.', 403);
  const d = item.draft;
  if (!d || d.state !== 'in_review') return fail('NOT_IN_REVIEW', 'Only a draft in review can be approved.', 409);
  // Owner, 7 Dec: a category deleted or moved out of the item's world since the save is refused here too.
  const byId = categoryLookup();
  const links = byId ? linkProblems(item.pillar, d.snapshot, byId) : [];
  if (links.length) fail('INVALID_CONTENT', 'This content is not valid.', 400, links);
  // v2.5.0: a new-board deck under MIN_DECK_CARDS can't go live (backend content.ts approveDraft).
  const size = deckSize(d.snapshot.body);
  if (size !== null && size < MIN_DECK_CARDS)
    fail(
      'DECK_TOO_SHORT',
      `This deck has ${size} card${size === 1 ? '' : 's'}. Add at least ${MIN_DECK_CARDS} before it goes live.`,
      409,
    );
  // Content limits (v2.7): the template's errors live doesn't already break as badly.
  const blocking = skipLimits ? [] : limitsOf(item).issues.filter((i) => i.blocksApprove);
  if (blocking.length)
    throw new ContentRuleError(
      'CONTENT_LIMIT',
      `This draft breaks ${blocking.length === 1 ? 'a content limit' : `${blocking.length} content limits`} of its template. Fix ${blocking.length === 1 ? 'it' : 'them'} before it goes live.`,
      409,
      limitLines(blocking),
      blocking.map(({ blocksApprove: _b, live: _l, ...issue }) => issue),
    );
  const held = heldMatchOf(d.snapshot.catalog);
  if (held && !acknowledgeHeld)
    fail(
      'HELD_CONTENT',
      'This draft matches content the workbook holds back. Confirm you have checked it.',
      409,
      held.reasons.map((r) => `catalog.${r.field}: matches held ${r.held.type} "${r.held.item}" (${r.held.why})`),
    );
  const version = item.liveVersion + 1;
  const n = cleanNote(note);
  const p = item.provenance;
  const cleared = p?.needsReview.map((x) => x.part) ?? [];
  const meta: NonNullable<ContentChange['meta']> = { version, summary: diffSummary(item.live, d.snapshot) };
  if (d.by === actor.id) meta.selfApproved = true;
  if (held) meta.acknowledgedHeld = true;
  if (cleared.length) meta.clearedReview = cleared;
  return {
    item: touch(item, now, {
      live: d.snapshot,
      liveVersion: version,
      livePublishedAt: now,
      liveApprovedBy: actor.id,
      liveApprovedByEmail: actor.email,
      liveApprovedByName: actor.name ?? null,
      draft: null,
      provenance:
        p && cleared.length
          ? {
              ...p,
              needsReview: [],
              clearedBy: {
                by: actor.id,
                byEmail: actor.email,
                byName: actor.name ?? null,
                at: now,
                version,
                via: 'approved',
              },
            }
          : p,
    }),
    change: entry('approved', actor, now, n, meta),
    version: {
      itemId: item.id,
      version,
      snapshot: d.snapshot,
      publishedAt: now,
      approvedBy: actor.id,
      approvedByEmail: actor.email,
      approvedByName: actor.name ?? null,
      action: 'published',
      note: n,
      by: actor.id,
      byEmail: actor.email,
      byName: actor.name ?? null,
      from: null,
    },
    publishes: 'published',
  };
}

export function requestChanges(
  item: StoredItem,
  note: string | null | undefined,
  actor: Actor,
  now: string,
): Transition {
  if (!isClinician(actor)) fail('CLINICIAN_ONLY', 'Only a clinician can request changes.', 403);
  const d = item.draft;
  if (!d || d.state !== 'in_review') return fail('NOT_IN_REVIEW', 'Only a draft in review can be sent back.', 409);
  const n = cleanNote(note) ?? fail('NOTE_REQUIRED', 'Say what needs to change.', 400);
  return {
    item: touch(item, now, { draft: { ...d, state: 'changes_requested', note: n, at: now } }),
    change: entry('changes_requested', actor, now, n, { state: 'changes_requested' }),
  };
}

export function unpublishItem(item: StoredItem, actor: Actor, now: string): Transition {
  if (item.retired) fail('ALREADY_RETIRED', 'This item is already unpublished.', 409);
  if (!item.live || item.liveVersion < 1)
    fail('NOT_PUBLISHED', 'This item was never approved, so it is not in the app. Discard the draft instead.', 409);
  return {
    item: touch(item, now, { retired: true }),
    change: entry('unpublished', actor, now, null, { version: item.liveVersion }),
    publishes: 'unpublished',
  };
}

export function restoreItem(item: StoredItem, actor: Actor, now: string): Transition {
  if (!item.retired) fail('NOT_RETIRED', 'This item is not unpublished.', 409);
  if (!item.live || item.liveVersion < 1)
    fail('NOT_PUBLISHED', 'This item was never approved, so there is nothing to restore.', 409);
  if (snapshotMoved(item, item.live))
    fail(
      'PILLAR_MISMATCH',
      `${item.id} moved to ${item.pillar} ${item.kind} after it was unpublished. Approve a draft in its new type to bring it back.`,
      409,
    );
  return {
    item: touch(item, now, { retired: false }),
    change: entry('restored', actor, now, null, { version: item.liveVersion }),
    publishes: 'restored',
  };
}

export function rollbackTo(
  item: StoredItem,
  target: StoredVersion,
  note: string | null | undefined,
  actor: Actor,
  now: string,
): Transition {
  if (target.itemId !== item.id) fail('VERSION_NOT_FOUND', 'No such version.', 404);
  if (target.version === item.liveVersion) fail('ALREADY_LIVE', 'That version is live now.', 409);
  if (snapshotMoved(item, target.snapshot))
    fail('PILLAR_MISMATCH', `That version is from before ${item.id} moved to ${item.pillar} ${item.kind}.`, 409);
  const version = item.liveVersion + 1;
  const n = cleanNote(note);
  const meta: NonNullable<ContentChange['meta']> = {
    version,
    summary: item.live ? diffSummary(item.live, target.snapshot) : ['new'],
  };
  const p = item.provenance;
  let provenance = p;
  if (p && target.approvedBy === 'workbook') {
    provenance = { ...p, needsReview: p.flagged.map((x) => ({ ...x })), clearedBy: null };
    if (p.flagged.length && !p.needsReview.length) meta.restoredReview = p.flagged.map((x) => x.part);
  } else if (p && p.needsReview.length) {
    meta.clearedReview = p.needsReview.map((x) => x.part);
    provenance = {
      ...p,
      needsReview: [],
      clearedBy: { by: target.approvedBy, byEmail: target.approvedByEmail, at: now, version, via: 'rollback' },
    };
  }
  return {
    item: touch(item, now, {
      live: target.snapshot,
      liveVersion: version,
      livePublishedAt: now,
      liveApprovedBy: target.approvedBy,
      liveApprovedByEmail: target.approvedByEmail,
      provenance,
    }),
    change: entry('rolled_back', actor, now, n, meta),
    version: {
      ...target,
      version,
      publishedAt: now,
      action: 'rolled_back',
      note: n,
      by: actor.id,
      byEmail: actor.email,
      byName: actor.name ?? null,
      from: target.version,
    },
    publishes: 'rolled_back',
  };
}

export function importDraft(
  item: StoredItem | null,
  input: { id: string; code?: string | null; pillar: ContentPillar; kind: string; catalog: unknown; body?: unknown },
  note: string | null | undefined,
  actor: Actor,
  now: string,
  source: DraftSource,
): Transition {
  const snapshot = { catalog: input.catalog, body: input.body ?? {} };
  if (!item) return createItem({ ...input, snapshot }, actor, now, source, 'in_review', cleanNote(note));
  const moves = item.pillar !== input.pillar || item.kind !== input.kind;
  // Server `561eda46` (option a, 7 Dec): a record that isn't live (unpublished or never
  // approved) takes the import's tab and type; the old ones go in the change log. A live one doesn't.
  if (moves && isLive(item))
    fail(
      'PILLAR_MISMATCH',
      `${item.id} is a live ${item.pillar} ${item.kind}. Unpublish it first to change its tab or type.`,
      409,
    );
  const movedFrom = moves ? { pillar: item.pillar, kind: item.kind } : null;
  const target = moves ? { ...item, pillar: input.pillar, kind: input.kind } : item;
  const next = checkedSnapshot(target, snapshot);
  return {
    ...(movedFrom ? { movedFrom } : {}),
    item: touch(target, now, {
      draft: {
        snapshot: next,
        state: 'in_review',
        note: cleanNote(note),
        by: actor.id,
        byEmail: actor.email,
        byName: actor.name ?? null,
        at: now,
        source,
      },
    }),
    change: entry('imported', actor, now, cleanNote(note), {
      summary: diffSummary(item.draft?.snapshot ?? item.live, next),
      state: 'in_review',
      ...(movedFrom ? { movedFrom } : {}),
    }),
  };
}

export const currentSnapshot = (i: Pick<StoredItem, 'draft' | 'live'>) => i.draft?.snapshot ?? i.live;
