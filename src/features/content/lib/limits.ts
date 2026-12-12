// Content panel limits (ADMIN_API.md › "Content panel limits"; backend content-limits.ts).
//
// The spec comes from GET admin/content/limits (TemplateLimits[]). Everything here is driven by that
// list: the template form's shape, its counts and rules, and the inline checks. Nothing here lists a
// template's fields. The checking functions mirror the backend's (resolve, checkField, checkLimits,
// gateLimits) so the panel shows, while typing, what approve will answer.

import { hasOnly } from '../api/types';

/* ---------- Types (backend content-limits.ts) ---------- */

export type TemplateRow = 'quiz' | 'games' | 'play' | 'do';
export type PlayMode = 'together' | 'later' | 'solo' | 'bothPhones';
export type SpicyRule = 'never' | 'only' | 'allowed';
export type Skin = 'light' | 'spicy';
export type LimitSeverity = 'error' | 'advice';
export type LimitRule =
  | 'count'
  | 'setting'
  | 'required'
  | 'fixed'
  | 'blank'
  | 'one-line'
  | 'number-matches-count'
  | 'spicy'
  | 'length'
  | 'choice'
  /** Owner, 7 Dec (server 1c203545): the text holds each of `values` ("{move}") at least once and no other {...}. */
  | 'tokens';

/** The rule applies only when the value at `field` (absolute path) is one of `is` (owner, 2 Dec). */
export interface LimitWhen {
  field: string;
  is: readonly string[];
}

export interface FieldLimit {
  field: string;
  alt?: readonly string[];
  label: string;
  rule: LimitRule;
  min?: number;
  max?: number;
  minFrom?: string;
  /** count: the maximum comes from the number at this path (the mirror of `minFrom`). */
  maxFrom?: string;
  values?: readonly string[];
  /** choice: what the panel shows for each of `values`. */
  labels?: readonly string[];
  /** setting / choice: the value when absent. Text: what a new item starts with. Count: entries a new item starts with. */
  default?: number | string;
  when?: LimitWhen;
  ordered?: boolean;
  optional?: boolean;
  skipWhen?: string;
  countOf?: readonly string[];
  strict?: boolean;
  oneText?: boolean;
  /** Not checked on a list entry that is plain text (an older "Spaghetti, 200 g" ingredient; server 03fd9a40). */
  textEntry?: boolean;
  severity: LimitSeverity;
  figma: string;
}

export interface TemplateLimits {
  template: string;
  name: string;
  row: TemplateRow;
  section: string;
  kind: 'board' | 'flow-part';
  type: string;
  appliesTo: string;
  modes: readonly PlayMode[];
  spicy: SpicyRule;
  skins: readonly Skin[];
  ending: string;
  fields: readonly FieldLimit[];
  fixed: readonly string[];
  notInModel: readonly string[];
}

export interface ContentLimitsSpec {
  version: string;
  source: string;
  templates: readonly TemplateLimits[];
}

/**
 * Owner, 2 Dec: no advice on how many questions or statements a deck has (Figma's ideal 8 to 15).
 * The hard limits (5 to 20) still apply. Dropped from the spec, the server's item check and import lines.
 * QC 24 panel B8 (12 Dec): no "8 dares" advice on Scratch either: the content spec writes 5, the
 * hard minimum. The server drops it from 2026-12-12.1; this keeps it off until that is deployed.
 */
export const isDroppedAdvice = (r: {
  field?: string;
  severity: LimitSeverity;
  rule: LimitRule;
  min?: number;
  max?: number;
}) =>
  r.severity === 'advice' &&
  r.rule === 'count' &&
  ((r.min === 8 && r.max === 15) || (r.field === 'body.deck.dares' && r.min === 8 && r.max === undefined));
export const isDroppedAdviceLine = (line: string) =>
  /\b8 to 15 (questions|statements|cards)\b/.test(line) || line.startsWith('body.deck.dares: at least 8 dares');
export function withoutDroppedAdvice(spec: ContentLimitsSpec): ContentLimitsSpec {
  return {
    ...spec,
    templates: spec.templates.map((t) => ({ ...t, fields: t.fields.filter((f) => !isDroppedAdvice(f)) })),
  };
}

export interface LimitIssue {
  field: string;
  rule: LimitRule;
  severity: LimitSeverity;
  message: string;
  min?: number;
  max?: number;
  actual?: number;
  values?: readonly string[];
  strict?: boolean;
}

export interface GatedIssue extends LimitIssue {
  /** Approving is refused (409 CONTENT_LIMIT) while this stays. */
  blocksApprove: boolean;
  /** Live already has this problem, no worse: reported, never blocking. */
  live: boolean;
}

/** ContentItem.limits: the server's check of the saved draft (or live without a draft). */
export interface ItemLimits {
  template: string | null;
  issues: GatedIssue[];
  blocksApprove: boolean;
}

export interface LimitReportRow {
  id: string;
  code: string | null;
  pillar: 'quiz' | 'play' | 'do';
  title: string;
  template: string;
  liveVersion: number;
  errors: number;
  advice: number;
  issues: string[];
}

export interface LimitReport {
  version: string;
  items: LimitReportRow[];
}

export interface LimitCheck {
  template: string | null;
  issues: LimitIssue[];
}

/** Modes in words (ADMIN_API.md: T, L, S, B). */
export const MODE_LABEL: Record<PlayMode, string> = {
  together: 'Together on my phone',
  later: 'Me now, partner later',
  solo: 'Just me',
  bothPhones: 'Together on both phones',
};
export const ROW_LABEL: Record<TemplateRow, string> = { quiz: 'Quiz', games: 'Games', play: 'Play', do: 'Do' };

/* ---------- Helpers ---------- */

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v);
const obj = (v: unknown): Json => (isObj(v) ? v : {});

export const templateOf = (spec: ContentLimitsSpec | undefined, key: string | null | undefined) =>
  key ? (spec?.templates.find((t) => t.template === key) ?? null) : null;

/** The boards an item can play (flow parts are shared screens with no content of their own). */
export const boardTemplates = (spec: ContentLimitsSpec | undefined) =>
  (spec?.templates ?? []).filter((t) => t.kind === 'board');

/** Spicy = `catalog.only` is or includes 'spicy', or the Spicy category. */
export const isSpicy = (catalog: unknown) => hasOnly(obj(catalog).only, 'spicy') || obj(catalog).category === 'spicy';

/** `catalog.skin: 'light'`: the item plays its light board, even in the Spicy world (owner, 2 Dec). */
export const playsLight = (catalog: unknown) => obj(catalog).skin === 'light';

/** The template offers a light / Spicy choice (spicy allowed and both skins drawn). */
export const hasSkinChoice = (t: TemplateLimits) =>
  t.spicy === 'allowed' && t.skins.includes('light') && t.skins.includes('spicy');

/* ---------- Which board an item plays (backend boardOf, app variants.ts) ---------- */

const DECK_BOARDS = [
  'fill-the-blank',
  'swipe-to-choose',
  'spin-the-bottle',
  'spin-and-play',
  'date-slots',
  'scratch-and-do',
  'pick-a-card',
  'act-it-out',
  'beat-the-clock',
  'draw-it',
  'rock-paper-scissors',
];
const PLAY_BOARD: Record<string, string> = { 'G-1-03': 'swipe-to-choose', 'G-1-07': 'act-it-out', 'G-1-06': 'draw-it' };
const PARTNER_PICKS_CODES = ['G-2-02', 'G-4-04'];
const HEART_KEEPS_OWN = 'Q-6-05';

export interface Subject {
  code: string | null;
  pillar: string;
  kind: string;
}

/**
 * The board this snapshot plays (the backend's `boardOf`). The server sends it as
 * `ContentItem.limits.template`; the panel uses this only where it has no server answer yet.
 */
export function boardOf(
  item: Subject,
  snapshot: { catalog?: unknown; body?: unknown } | null | undefined,
): string | null {
  const c = obj(snapshot?.catalog);
  const b = obj(snapshot?.body);
  const deckType = obj(b.deck).type;
  if (
    (item.code && PARTNER_PICKS_CODES.includes(item.code)) ||
    c.screen === 'V-RU' ||
    deckType === 'partner-picks' ||
    deckType === 'V-2T' ||
    deckType === 'L-WJ'
  )
    return 'partner-picks';
  if (typeof deckType === 'string' && DECK_BOARDS.includes(deckType)) return deckType;
  if (item.code && PLAY_BOARD[item.code]) return PLAY_BOARD[item.code]!;
  const screen = c.screen;
  if (item.pillar === 'quiz') {
    if (screen === 'Quiz 4') return 'pick-one';
    if (deckType === 'V-TX' || screen === 'V-TX') return 'open-answer';
    if (deckType === 'V-NH' || screen === 'V-NH') return 'never-have-i-ever';
    if ((deckType === 'V-YNM' || screen === 'V-YNM') && isSpicy(c)) return 'hold-the-heart';
    if (deckType === 'V-YNM' && item.code !== HEART_KEEPS_OWN) return 'hold-the-heart';
    return null;
  }
  if (item.pillar === 'play') return screen === 'Play 9' || item.kind === 'play-shelf' ? 'shelf' : null;
  if (item.pillar === 'do') {
    if (c.sub === 'Cook together') return 'cook-together';
    if (screen === 'Do 3' || item.kind === 'do-outside') return 'outdoor';
  }
  return null;
}

/**
 * How a new item lands on a board: the pillar, kind and markers `boardOf` reads (deck type, screen,
 * sub). This is the inverse of `boardOf`, not a field list: the fields come from the spec. Partner
 * picks and Act It Out start from their own deck types (owner, 2 Dec); the older items that play them
 * by code or screen keep their own shapes. A board the panel doesn't know yet can't be created.
 */
export interface CreateRecipe {
  pillar: 'quiz' | 'play' | 'do';
  kind: string;
  /** Catalog markers the server's `boardOf` and the app's `variantOfRow` read (`screen`, `type`, `sub`). */
  catalog?: Json;
  /** Markers that replace `catalog` ones on the Spicy skin (Hold the heart: `V-YNM`, light `Result`). */
  spicyCatalog?: Json;
  deckType?: string;
  /** Shown before and while creating: what the app can't do with this template yet. */
  caveat?: string;
}
// The app routes a panel card without a content code by its row's `screen` (variants.ts
// `variantOfRow`, `isDoGame`), like the Figma drafts carry: so every recipe sets it.
const deckBoard = (type: string): CreateRecipe => ({
  pillar: 'do',
  kind: 'do-home',
  deckType: type,
  catalog: { screen: type },
});
const RECIPES: Record<string, CreateRecipe> = {
  'pick-one': { pillar: 'quiz', kind: 'quiz-turn', catalog: { screen: 'Quiz 4' } },
  'fill-the-blank': {
    pillar: 'quiz',
    kind: 'quiz-turn',
    deckType: 'fill-the-blank',
    catalog: { screen: 'fill-the-blank' },
  },
  'hold-the-heart': {
    pillar: 'quiz',
    kind: 'type-quiz',
    deckType: 'V-YNM',
    catalog: { screen: 'Result', type: 'V-YNM' },
    spicyCatalog: { screen: 'V-YNM', type: 'V-YNM' },
  },
  'swipe-to-choose': {
    pillar: 'quiz',
    kind: 'quiz-turn',
    deckType: 'swipe-to-choose',
    catalog: { screen: 'swipe-to-choose' },
  },
  'spin-the-bottle': {
    pillar: 'quiz',
    kind: 'quiz-turn',
    deckType: 'spin-the-bottle',
    catalog: { screen: 'spin-the-bottle' },
  },
  'never-have-i-ever': {
    pillar: 'quiz',
    kind: 'type-quiz',
    deckType: 'V-NH',
    catalog: { screen: 'V-NH', type: 'V-NH' },
  },
  'open-answer': { pillar: 'quiz', kind: 'type-quiz', deckType: 'V-TX', catalog: { screen: 'V-TX', type: 'V-TX' } },
  'partner-picks': {
    pillar: 'quiz',
    kind: 'type-quiz',
    deckType: 'partner-picks',
    catalog: { screen: 'partner-picks', type: 'partner-picks' },
  },
  'pick-a-card': deckBoard('pick-a-card'),
  'act-it-out': deckBoard('act-it-out'),
  'scratch-and-do': deckBoard('scratch-and-do'),
  'spin-and-play': deckBoard('spin-and-play'),
  'date-slots': deckBoard('date-slots'),
  'beat-the-clock': deckBoard('beat-the-clock'),
  'draw-it': deckBoard('draw-it'),
  'rock-paper-scissors': deckBoard('rock-paper-scissors'),
  'cook-together': {
    pillar: 'do',
    kind: 'do-home',
    catalog: { sub: 'Cook together', screen: 'Do 1' },
    caveat:
      'Roles, the together line, who does each step, tips and timer notes play on iOS 17 and Android 20 and later. Older builds play the steps and amounts, and split the steps between you themselves.',
  },
  outdoor: {
    pillar: 'do',
    kind: 'do-outside',
    catalog: { screen: 'Do 3' },
    caveat:
      'Place, best time, budget for two and distance are not in the content model yet, so this form has only the Catalog tab. A description and steps can come in through Import (see the sample test items).',
  },
};
const NOT_CREATABLE: Record<string, string> = {
  shelf:
    'Couples add their own Shelf games; the defaults (Backgammon, Chess) are built into the app, not panel content.',
};

/** How a new item of this template lands on its board, without the spec (the data-entry import). */
export const recipeOf = (template: string): CreateRecipe | null => RECIPES[template] ?? null;

export function createRecipe(t: TemplateLimits): { recipe: CreateRecipe } | { reason: string } {
  if (t.kind !== 'board') return { reason: 'A shared screen, not a board.' };
  if (NOT_CREATABLE[t.template]) return { reason: NOT_CREATABLE[t.template]! };
  const recipe = RECIPES[t.template];
  return recipe ? { recipe } : { reason: 'The panel doesn’t know how to start this template yet.' };
}

/** The catalog markers a new item of this recipe carries, for its skin. */
export const recipeCatalog = (recipe: CreateRecipe, spicy: boolean): Json => ({
  ...(recipe.catalog ?? {}),
  ...(spicy ? (recipe.spicyCatalog ?? {}) : {}),
});

/* ---------- Paths ---------- */

interface Hit {
  path: string;
  value: unknown;
  parent: Json | null;
  /** Reached through a list entry that is plain text (`textEntry` rules skip it). */
  text?: boolean;
}

/** Every value at `path` (`a.b[].c`: one hit per entry; a missing list gives no hits). */
export function resolve(root: unknown, path: string): Hit[] {
  let hits: Hit[] = [{ path: '', value: root, parent: null }];
  for (const part of path.split('.')) {
    const each = part.endsWith('[]');
    const key = each ? part.slice(0, -2) : part;
    const next: Hit[] = [];
    for (const h of hits) {
      const parent = isObj(h.value) ? h.value : null;
      const v = parent ? parent[key] : undefined;
      const at = h.path ? `${h.path}.${key}` : key;
      const text = h.text || undefined;
      if (!each) next.push({ path: at, value: v, parent, ...(text ? { text } : {}) });
      else if (Array.isArray(v))
        v.forEach((x, i) =>
          next.push({
            path: `${at}[${i}]`,
            value: x,
            parent: isObj(x) ? x : parent,
            ...(text || typeof x === 'string' ? { text: true } : {}),
          }),
        );
    }
    hits = next;
  }
  return hits;
}

function resolveField(root: unknown, f: Pick<FieldLimit, 'field' | 'alt'>): Hit[] {
  for (const p of [f.field, ...(f.alt ?? [])]) {
    const hits = resolve(root, p);
    if (hits.some((h) => h.value !== undefined)) return hits;
  }
  return resolve(root, f.field);
}

/**
 * The item's count for its meta line (owner, 2 Dec): the template's first list with a hard count
 * rule, as stored on this snapshot ("10 questions", "5 rounds"). Null when the template has none.
 */
export function itemCount(t: TemplateLimits, root: unknown): { n: number; label: string } | null {
  const rule = t.fields.find((f) => f.rule === 'count' && f.severity === 'error' && !f.field.includes('[]'));
  if (!rule) return null;
  const v = resolveField(root, rule)[0]?.value;
  const n = Array.isArray(v) ? v.length : rule.oneText && typeof v === 'string' && v.trim() ? 1 : 0;
  return { n, label: rule.label };
}

/** "body.cards[3].pick" → ["body", "cards", 3, "pick"]. */
export function pathKeys(path: string): (string | number)[] {
  const out: (string | number)[] = [];
  for (const part of path.split('.')) {
    const m = /^([^[]*)((\[\d+\])*)$/.exec(part);
    if (!m) {
      out.push(part);
      continue;
    }
    if (m[1]) out.push(m[1]);
    for (const idx of m[2]!.match(/\d+/g) ?? []) out.push(Number(idx));
  }
  return out;
}

export function getAt(root: unknown, keys: readonly (string | number)[]): unknown {
  let cur: unknown = root;
  for (const k of keys) {
    if (typeof k === 'number') cur = Array.isArray(cur) ? cur[k] : undefined;
    else cur = isObj(cur) ? cur[k] : undefined;
  }
  return cur;
}

/** An immutable set that keeps key order; `undefined` removes the key. Missing parents are created. */
export function setAt<T>(root: T, keys: readonly (string | number)[], value: unknown): T {
  if (!keys.length) return value as T;
  const [k, ...rest] = keys;
  if (typeof k === 'number') {
    const arr = Array.isArray(root) ? [...(root as unknown[])] : [];
    arr[k] = setAt(arr[k], rest, value);
    return arr as T;
  }
  const src: Json = isObj(root) ? root : {};
  const next = setAt(src[k!], rest, value);
  if (next === undefined) {
    const { [k!]: _drop, ...others } = src;
    return others as T;
  }
  return (
    k! in src
      ? Object.fromEntries(Object.entries(src).map(([key, v]) => [key, key === k ? next : v]))
      : { ...src, [k!]: next }
  ) as T;
}

/* ---------- Checking (backend checkField / checkLimits / gateLimits) ---------- */

const range = (min?: number, max?: number) =>
  min !== undefined && max !== undefined
    ? min === max
      ? `exactly ${min}`
      : `${min} to ${max}`
    : min !== undefined
      ? `at least ${min}`
      : `at most ${max}`;
const nonEmpty = (v: unknown) => (typeof v === 'string' ? v.trim().length > 0 : v !== undefined && v !== null);
const BLANK = /_{3,}/g;

function sameLabels(v: unknown, values: readonly string[], ordered: boolean): boolean {
  if (typeof v === 'string') return values.length === 1 && v === values[0];
  if (!Array.isArray(v) || v.length !== values.length || v.some((x) => typeof x !== 'string')) return false;
  if (ordered) return v.every((x, i) => x === values[i]);
  const want = [...values].sort();
  return [...(v as string[])].sort().every((x, i) => x === want[i]);
}

/** The value a `when` reads: the stored value, else the choice's default from the same spec. */
function whenValue(root: unknown, when: LimitWhen, fields: readonly FieldLimit[]): unknown {
  const v = resolve(root, when.field)[0]?.value;
  if (v !== undefined && v !== null && v !== '') return v;
  return fields.find((f) => f.field === when.field && f.default !== undefined)?.default;
}

/** The rule's `when` holds on this snapshot (no `when`: always). */
export function whenHolds(root: unknown, f: Pick<FieldLimit, 'when'>, fields: readonly FieldLimit[]): boolean {
  if (!f.when) return true;
  const v = whenValue(root, f.when, fields);
  return typeof v === 'string' && f.when.is.includes(v);
}

const numAt = (root: unknown, path: string | undefined) => {
  const v = path ? resolve(root, path)[0]?.value : undefined;
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
};

function checkField(root: unknown, f: FieldLimit, out: LimitIssue[], fields: readonly FieldLimit[] = []): void {
  if (!whenHolds(root, f, fields)) return;
  const base = { rule: f.rule, severity: f.severity, ...(f.strict ? { strict: true } : {}) };
  for (const h of resolveField(root, f)) {
    if (f.skipWhen && h.parent && h.parent[f.skipWhen] !== undefined && h.parent[f.skipWhen] !== null) continue;
    if (f.textEntry && h.text) continue;
    const v = h.value;
    if (v === undefined && f.optional) continue;
    switch (f.rule) {
      case 'count': {
        const n = Array.isArray(v) ? v.length : f.oneText && typeof v === 'string' && v.trim() ? 1 : 0;
        // A number outside the rule's own range doesn't move the bounds (server, 2 Dec): its own
        // setting reports it once (perRound 5: "Cards per round: 2 to 4"), not every round.
        const inRange = (n: number | undefined) =>
          n !== undefined && (f.min === undefined || n >= f.min) && (f.max === undefined || n <= f.max) ? n : undefined;
        const fromMin = inRange(numAt(root, f.minFrom));
        const fromMax = inRange(numAt(root, f.maxFrom));
        const min = fromMin !== undefined ? Math.max(f.min ?? 0, fromMin) : f.min;
        const max = fromMax !== undefined ? Math.min(f.max ?? fromMax, fromMax) : f.max;
        if ((min !== undefined && n < min) || (max !== undefined && n > max)) {
          const why =
            f.minFrom && f.maxFrom && min === max && fromMin !== undefined
              ? ''
              : f.minFrom && min !== f.min
                ? ` (one per round: ${min} rounds)`
                : '';
          out.push({
            ...base,
            field: h.path,
            message: `${range(min, max)} ${f.label}${why}, has ${n}.`,
            ...(min !== undefined ? { min } : {}),
            ...(max !== undefined ? { max } : {}),
            actual: n,
          });
        }
        break;
      }
      case 'setting':
        // Absent with a default: it reads as the default (server, 2 Dec).
        if (v === undefined && f.default !== undefined) break;
        if (typeof v !== 'number' || (f.min !== undefined && v < f.min) || (f.max !== undefined && v > f.max))
          out.push({
            ...base,
            field: h.path,
            message: `${f.label}: ${range(f.min, f.max)}.`,
            ...(f.min !== undefined ? { min: f.min } : {}),
            ...(f.max !== undefined ? { max: f.max } : {}),
            ...(typeof v === 'number' ? { actual: v } : {}),
          });
        break;
      case 'required':
        if (!nonEmpty(v)) out.push({ ...base, field: h.path, message: `${f.label}: required.` });
        break;
      case 'fixed':
        if (!sameLabels(v, f.values ?? [], !!f.ordered))
          out.push({
            ...base,
            field: h.path,
            message: `${f.label}: fixed as ${(f.values ?? []).join(' · ')}.`,
            values: f.values ?? [],
          });
        break;
      case 'blank': {
        const n = typeof v === 'string' ? (v.match(BLANK) ?? []).length : 0;
        if (typeof v === 'string' && n !== 1)
          out.push({
            ...base,
            field: h.path,
            message: `${f.label}: mark the blank with ___ once, has ${n}.`,
            min: 1,
            max: 1,
            actual: n,
          });
        break;
      }
      case 'tokens': {
        if (typeof v !== 'string') break;
        const want = f.values ?? [];
        const missing = want.filter((t) => !v.includes(t));
        const other = [...new Set((v.match(/\{[^{}]*\}/g) ?? []).filter((t) => !want.includes(t)))];
        if (missing.length || other.length)
          out.push({
            ...base,
            field: h.path,
            message: `${f.label}: use ${want.join(', ')}${missing.length ? `; missing ${missing.join(', ')}` : ''}${other.length ? `; not a slot: ${other.join(', ')}` : ''}.`,
            values: want,
          });
        break;
      }
      case 'one-line':
        if (typeof v === 'string' && /[\r\n]/.test(v))
          out.push({ ...base, field: h.path, message: `${f.label}: one line, no line breaks.` });
        break;
      case 'number-matches-count': {
        if (typeof v !== 'string') break;
        const list = resolveField(root, { field: f.countOf?.[0] ?? '', alt: f.countOf?.slice(1) })[0]?.value;
        const count = Array.isArray(list) ? list.length : null;
        const wrong = count === null ? [] : (v.match(/\b\d+\b/g) ?? []).map(Number).filter((n) => n !== count);
        if (wrong.length)
          out.push({
            ...base,
            field: h.path,
            message: `${f.label}: says ${wrong[0]}, the deck has ${count}. Any number must match the card count.`,
            actual: wrong[0],
            min: count!,
            max: count!,
          });
        break;
      }
      case 'length':
        if (typeof v === 'string' && f.max !== undefined && v.trim().length > f.max)
          out.push({
            ...base,
            field: h.path,
            message: `${f.label}: at most ${f.max} characters, has ${v.trim().length}.`,
            max: f.max,
            actual: v.trim().length,
          });
        break;
      case 'choice':
        if (v === undefined || v === null || v === '') {
          if (f.default === undefined)
            out.push({
              ...base,
              field: h.path,
              message: `${f.label}: choose one.`,
              values: f.labels ?? f.values ?? [],
            });
        } else if (typeof v !== 'string' || !(f.values ?? []).includes(v))
          out.push({
            ...base,
            field: h.path,
            message: `${f.label}: one of ${(f.labels ?? f.values ?? []).join(' · ')}.`,
            values: f.labels ?? f.values ?? [],
          });
        break;
      case 'spicy':
        break;
    }
  }
}

/** The quiz description rule: the detail page's strict `required` rule (owner answer 4). */
const quizDescriptionRule = (spec: ContentLimitsSpec) =>
  templateOf(spec, 'detail-page')?.fields.find((f) => f.rule === 'required' && f.strict) ?? null;

/**
 * Checks a snapshot against a template (the backend's `checkLimits`, with the board chosen by the
 * caller). `template` null: a quiz still needs its description (reported under `detail-page`).
 */
export function checkLimits(
  spec: ContentLimitsSpec,
  pillar: string,
  template: string | null,
  snapshot: { catalog?: unknown; body?: unknown } | null | undefined,
): LimitCheck {
  const board = templateOf(spec, template);
  const quiz = pillar === 'quiz';
  const key = board ? board.template : quiz ? 'detail-page' : null;
  if (!key || !snapshot) return { template: key, issues: [] };
  const out: LimitIssue[] = [];
  const desc = quizDescriptionRule(spec);
  if (quiz && desc) checkField(snapshot, desc, out);
  if (!board) return { template: key, issues: out };
  const spicy = isSpicy(snapshot.catalog);
  // Owner, 2 Dec: a game with no Spicy version may sit in the Spicy world, marked `skin: 'light'`.
  if (board.spicy === 'never' && spicy && !playsLight(snapshot.catalog))
    out.push({
      field: 'catalog.only',
      rule: 'spicy',
      severity: 'error',
      message: `${board.name} has no spicy version.`,
    });
  if (board.spicy === 'only' && !spicy)
    out.push({
      field: 'catalog.only',
      rule: 'spicy',
      severity: 'error',
      message: `${board.name} is spicy only: set only to spicy.`,
    });
  for (const f of board.fields) checkField(snapshot, f, out, board.fields);
  if (board.row === 'quiz' || board.row === 'games') {
    const count = board.fields.find((f) => f.rule === 'count' && f.severity === 'error');
    for (const f of templateOf(spec, 'detail-page')?.fields ?? []) {
      if (f.rule === 'required') continue;
      if (f.rule === 'number-matches-count') {
        if (board.row === 'quiz' && count)
          checkField(snapshot, { ...f, countOf: [count.field, ...(count.alt ?? [])] }, out);
      } else checkField(snapshot, f, out);
    }
  }
  return { template: key, issues: out };
}

function distance(i: Pick<LimitIssue, 'min' | 'max' | 'actual'>): number | null {
  if (i.actual === undefined) return null;
  if (i.min !== undefined && i.actual < i.min) return i.min - i.actual;
  if (i.max !== undefined && i.actual > i.max) return i.actual - i.max;
  return 0;
}

/** Live already has this problem at least as badly (same field, rule, board): never blocks. */
export function isGrandfathered(issue: LimitIssue, live: LimitCheck | null, template: string | null): boolean {
  if (issue.strict || !live || live.template !== template) return false;
  const was = live.issues.find(
    (l) => l.field === issue.field && l.rule === issue.rule && l.severity === issue.severity,
  );
  if (!was) return false;
  const now = distance(issue);
  const before = distance(was);
  return now === null || before === null || now <= before;
}

export function gateLimits(draft: LimitCheck, live: LimitCheck | null): GatedIssue[] {
  return draft.issues.map((i) => {
    const old = isGrandfathered(i, live, draft.template);
    return { ...i, live: old, blocksApprove: i.severity === 'error' && !old };
  });
}

export const limitLines = (issues: readonly LimitIssue[]) => issues.map((i) => `${i.field}: ${i.message}`);

/* ---------- The template form, from the spec's field paths ---------- */

/** One editable thing in the template form. `path` uses `[]` for "each entry". */
export type FormNode =
  | { kind: 'text'; path: string; label: string; multiline: boolean; rules: FieldLimit[] }
  | { kind: 'number'; path: string; label: string; rules: FieldLimit[] }
  | {
      kind: 'choice';
      path: string;
      label: string;
      values: readonly string[];
      labels: readonly string[];
      default?: string;
      rules: FieldLimit[];
    }
  | {
      kind: 'fixed';
      path: string;
      label: string;
      values: readonly string[];
      ordered: boolean;
      optional: boolean;
      rules: FieldLimit[];
    }
  | {
      kind: 'list';
      path: string;
      label: string;
      itemLabel: string;
      /** Entries are text (`challenges[]`) or objects with these child nodes. */
      item: 'text' | FormNode[];
      /** No count rule of its own (the spec only reaches into existing entries): no add or remove. */
      fixedLength: boolean;
      skipWhen?: string;
      rules: FieldLimit[];
    };

const singular = (s: string) => {
  const w = s.trim();
  const cap = w.charAt(0).toUpperCase() + w.slice(1);
  if (/ies$/i.test(cap)) return cap.replace(/ies$/i, 'y');
  if (/ches$|shes$|sses$/i.test(cap)) return cap.replace(/es$/i, '');
  return cap.replace(/s$/i, '');
};
const lastKey = (p: string) => p.split('.').pop()!.replace(/\[\]$/, '');
const humanKey = (k: string) => singular(k.replace(/([a-z])([A-Z])/g, '$1 $2'));

/**
 * The path each field edits on this snapshot: the field's own path, or the first `alt` that holds
 * data (G-1-03 keeps its statements in `body.deck.rounds[].q`). A child follows its list's choice.
 */
function activePaths(fields: readonly FieldLimit[], root: unknown): Map<FieldLimit, string> {
  const out = new Map<FieldLimit, string>();
  const lists = new Map<string, string>(); // primary list path → active list path
  for (const f of fields) {
    const candidates = [f.field, ...(f.alt ?? [])];
    let active = candidates.find((p) => resolve(root, p).some((h) => h.value !== undefined)) ?? f.field;
    // A child of a list that resolved to an alt path takes the alt with the same list prefix.
    const prefix = f.field.includes('[]') ? f.field.slice(0, f.field.indexOf('[]')) : null;
    if (prefix && lists.has(prefix)) {
      const listActive = lists.get(prefix)!;
      active = candidates.find((p) => p.startsWith(`${listActive}[]`)) ?? active;
    }
    if (f.rule === 'count' && !f.field.includes('[]')) lists.set(f.field, active);
    out.set(f, active);
  }
  return out;
}

/**
 * The form tree for a template on a snapshot: lists (with object or text entries, nested lists),
 * texts, numbers and fixed label sets, in the spec's order. `catalog.*` fields live in the Catalog
 * tab and are left out. Rules on the same path are gathered on one node.
 */
export function templateForm(fields: readonly FieldLimit[], root: unknown): FormNode[] {
  const active = activePaths(
    fields.filter((f) => !f.field.startsWith('catalog.') && whenHolds(root, f, fields)),
    root,
  );
  const entries = [...active.entries()].map(([f, path]) => ({ f, path }));
  const byPath = new Map<string, FieldLimit[]>();
  for (const { f, path } of entries) byPath.set(path, [...(byPath.get(path) ?? []), f]);

  const isListPath = (p: string) =>
    (byPath.get(p) ?? []).some((f) => f.rule === 'count') || entries.some(({ path }) => path.startsWith(`${p}[]`));

  const build = (prefix: string, paths: string[]): FormNode[] => {
    const seen = new Set<string>();
    const nodes: FormNode[] = [];
    for (const p of paths) {
      // The node directly under `prefix`: "body.cards" for "body.cards[].pick" at the root.
      const rest = prefix ? p.slice(prefix.length + 1) : p;
      const head = prefix
        ? `${prefix}.${rest.split(/\[\]/)[0]!.split('.')[0]}`
        : p.includes('[]')
          ? p.slice(0, p.indexOf('[]'))
          : p;
      const nodePath = prefix ? head : head;
      if (seen.has(nodePath)) continue;
      seen.add(nodePath);
      const rules = byPath.get(nodePath) ?? [];
      if (isListPath(nodePath)) {
        const childPaths = [...new Set(entries.map((e) => e.path).filter((x) => x.startsWith(`${nodePath}[].`)))];
        const eachRules = byPath.get(`${nodePath}[]`) ?? [];
        const countRule = rules.find((r) => r.rule === 'count');
        const childLabel = childPaths.length ? null : eachRules[0]?.label;
        nodes.push({
          kind: 'list',
          path: nodePath,
          label: countRule?.label ?? humanKey(lastKey(nodePath)),
          itemLabel: childLabel ?? singular(countRule?.label ?? lastKey(nodePath)),
          item: childPaths.length ? build(`${nodePath}[]`, childPaths) : 'text',
          fixedLength: !countRule,
          skipWhen: [...rules, ...entries.filter((e) => e.path.startsWith(`${nodePath}[]`)).map((e) => e.f)].find(
            (r) => r.skipWhen,
          )?.skipWhen,
          rules: [...rules, ...eachRules],
        });
        continue;
      }
      const choice = rules.find((r) => r.rule === 'choice');
      if (choice) {
        const values = choice.values ?? [];
        nodes.push({
          kind: 'choice',
          path: nodePath,
          label: choice.label,
          values,
          labels: values.map((v, i) => choice.labels?.[i] ?? v),
          ...(typeof choice.default === 'string' ? { default: choice.default } : {}),
          rules,
        });
        continue;
      }
      const fixed = rules.find((r) => r.rule === 'fixed');
      if (fixed) {
        nodes.push({
          kind: 'fixed',
          path: nodePath,
          label: fixed.label,
          values: fixed.values ?? [],
          ordered: !!fixed.ordered,
          optional: !!fixed.optional,
          rules,
        });
        continue;
      }
      if (rules.some((r) => r.rule === 'setting')) {
        nodes.push({ kind: 'number', path: nodePath, label: rules[0]!.label, rules });
        continue;
      }
      nodes.push({
        kind: 'text',
        path: nodePath,
        label: rules[0]?.label ?? humanKey(lastKey(nodePath)),
        multiline: !rules.some((r) => r.rule === 'one-line'),
        rules,
      });
    }
    return nodes;
  };
  return build(
    '',
    entries.map((e) => e.path),
  );
}

/** "body.cards[].pick" with indexes [3] → "body.cards[3].pick". */
export function concrete(path: string, indexes: readonly number[]): string {
  let i = 0;
  return path.replace(/\[\]/g, () => `[${indexes[i++] ?? 0}]`);
}

/** Count rules of a list in words: "5 to 20 to go live · 8 to 15 recommended". */
export function countHint(rules: readonly FieldLimit[]): string | null {
  const parts = rules
    .filter((r) => r.rule === 'count')
    .map((r) => {
      const n = range(r.min, r.max);
      const from = r.minFrom ? ` (and one per ${humanKey(lastKey(r.minFrom)).toLowerCase()})` : '';
      return r.severity === 'error' ? `${n}${from}${r.strict ? ', always' : ''} to go live` : `${n} recommended`;
    });
  return parts.length ? parts.join(' · ') : null;
}

/** A setting's rules in words: "exactly 8 (if set)", "15 to 120, default 45". */
export function settingHint(rules: readonly FieldLimit[]): string | null {
  const r = rules.find((x) => x.rule === 'setting');
  if (!r) return null;
  return `${range(r.min, r.max)}${typeof r.default === 'number' ? `, default ${r.default}` : r.optional ? ' (if set)' : ''}`;
}

/** A text's length rule in words: "At most 20 characters." */
export function lengthHint(rules: readonly FieldLimit[]): string | null {
  const r = rules.find((x) => x.rule === 'length' && x.max !== undefined);
  return r ? `At most ${r.max} characters.` : null;
}

/** The default a node starts with (setting, choice or text `default`), if any. */
const nodeDefault = (node: FormNode): unknown => node.rules.find((r) => r.default !== undefined)?.default;

/** How many entries a new list starts with: an exact count, else the count rule's `default`. */
function startCount(node: Extract<FormNode, { kind: 'list' }>): number {
  const counts = node.rules.filter((r) => r.rule === 'count' && r.severity === 'error');
  const exact = counts.find((r) => r.min !== undefined && r.min === r.max);
  if (exact) return exact.min!;
  const d = counts.find((r) => typeof r.default === 'number')?.default;
  return typeof d === 'number' ? d : 0;
}

/** The value a new entry of a list starts with. */
export function emptyEntry(node: Extract<FormNode, { kind: 'list' }>): unknown {
  if (node.item === 'text') return '';
  const o: Json = {};
  for (const child of node.item) o[lastKey(child.path)] = startValue(child);
  for (const k of Object.keys(o)) if (o[k] === undefined) delete o[k];
  return o;
}

/**
 * What a field starts with in a new entry or item: a list starts with its exact count (Pick one: 3
 * options) or its `default` count of empty entries (Pick a Card: 5 rounds of 3 cards); a setting,
 * choice or text with a `default` starts with it; a fixed set is filled in.
 */
function startValue(node: FormNode): unknown {
  const d = nodeDefault(node);
  switch (node.kind) {
    case 'list':
      return Array.from({ length: startCount(node) }, () => emptyEntry(node));
    case 'number':
      return typeof d === 'number' ? d : undefined;
    case 'choice':
      return typeof d === 'string' ? d : undefined;
    case 'fixed':
      return [...node.values];
    case 'text':
      return typeof d === 'string' ? d : '';
  }
}

/**
 * Removes the values of fields whose `when` no longer holds (Never have I ever back to Standard:
 * every card's left and right answers go).
 */
export function dropWhenOff<T>(root: T, fields: readonly FieldLimit[]): T {
  let out = root;
  for (const f of fields) {
    if (!f.when || whenHolds(out, f, fields)) continue;
    for (const h of resolve(out, f.field).reverse())
      if (h.value !== undefined && h.parent) out = setAt(out, pathKeys(h.path), undefined);
  }
  return out;
}

/**
 * The body a new item of this template starts with: the recipe's deck type, empty lists for every
 * top-level list, and fixed label sets filled in (they must read exactly so when present).
 */
export function starterBody(t: TemplateLimits, recipe: CreateRecipe): Json {
  let body: Json = recipe.deckType ? { deck: { type: recipe.deckType } } : {};
  // Choices first: what they start as decides which other fields show (`when`).
  for (const pass of ['choice', 'rest'] as const)
    for (const node of templateForm(t.fields, { body })) {
      const keys = pathKeys(node.path);
      if (keys[0] !== 'body' || (pass === 'choice') !== (node.kind === 'choice')) continue;
      if (node.kind === 'list' && !node.fixedLength) body = setAt(body, keys.slice(1), startValue(node));
      else if (node.kind === 'fixed')
        body = setAt(body, keys.slice(1), node.values.length === 1 ? node.values[0] : [...node.values]);
      else if (node.kind !== 'list' && nodeDefault(node) !== undefined)
        body = setAt(body, keys.slice(1), startValue(node));
    }
  return body;
}

/** Issues by concrete path, for showing each under its field. */
export function issuesByPath<T extends LimitIssue>(issues: readonly T[]): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const i of issues) m.set(i.field, [...(m.get(i.field) ?? []), i]);
  return m;
}
