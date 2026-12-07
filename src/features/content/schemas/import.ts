// Validates a pasted or uploaded content import (ContentImportItem[], at most 200) before it is
// sent. The server checks again and rejects items one by one; this catches mistakes early.
import { z } from 'zod';
import type { ContentImportItem } from '../api/types';
import { KINDS_BY_PILLAR } from '../api/types';
import type { CategoryLine } from '../lib/categories';
import { convertDataEntry, isDataEntryFile, type DataEntryContext, type DataEntryParse } from '../lib/data-entry';
import { minutesOf } from '../lib/entry';
import { withListingFields } from '../lib/listing';

const ALL_KINDS = Object.values(KINDS_BY_PILLAR).flat();

export const importItemSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,79}$/, 'id: lowercase letters, digits and dashes, at most 80'),
    code: z
      .string()
      .regex(/^[A-Z][A-Z0-9-]{0,19}$/, 'code: like Q-1-01')
      .nullable()
      .optional(),
    pillar: z.enum(['quiz', 'play', 'do']),
    kind: z.string().refine((k) => ALL_KINDS.includes(k), 'kind: not a known kind'),
    catalog: z.looseObject({
      title: z
        .string()
        .trim()
        .min(1, 'catalog.title: 1 to 120 characters')
        .max(120, 'catalog.title: 1 to 120 characters'),
      where: z
        .array(z.enum(['anywhere', 'home', 'out', 'outside', 'apart']))
        .min(1)
        .optional(),
      minutes: z.number().int().min(1).max(10080).optional(),
      howItWorks: z
        .array(z.string().trim().min(1).max(60, 'catalog.howItWorks: up to 3 lines of 60 characters'))
        .max(3, 'catalog.howItWorks: up to 3 lines of 60 characters')
        .optional(),
    }),
    body: z.record(z.string(), z.unknown()).optional(),
  })
  .superRefine((v, ctx) => {
    if (!KINDS_BY_PILLAR[v.pillar].includes(v.kind))
      ctx.addIssue({ code: 'custom', path: ['kind'], message: `kind: ${v.kind} is not a ${v.pillar} kind` });
    const body = v.body ?? {};
    if (v.kind.startsWith('type-')) {
      const deck = body.deck as Record<string, unknown> | undefined;
      if (!deck || typeof deck !== 'object' || typeof deck.type !== 'string')
        ctx.addIssue({
          code: 'custom',
          path: ['body', 'deck'],
          message: 'body.deck: required for a type item, with a type',
        });
    }
    if ((v.kind === 'quiz-turn' || v.kind === 'quiz-deck') && !(Array.isArray(body.cards) && body.cards.length > 0)) {
      ctx.addIssue({ code: 'custom', path: ['body', 'cards'], message: 'body.cards: at least one card' });
    }
    if (Array.isArray(body.cards)) {
      (body.cards as unknown[]).forEach((c, i) => {
        const t = (c as { text?: unknown })?.text;
        if (typeof t !== 'string' || !t.trim() || t.length > 1000)
          ctx.addIssue({
            code: 'custom',
            path: ['body', 'cards', i, 'text'],
            message: `body.cards[${i}].text: 1 to 1000 characters`,
          });
      });
    }
  });

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v);

/** A data-entry id ("WAR-Q01", "REA-G16"): kept as the code; the id is its lowercase form. */
export const SOURCE_ID = /^[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+$/;

/**
 * The data-entry sheet's item keys, mapped to the snapshot (owner, 2 Dec). Applied before the
 * check, only where the item doesn't already carry the target:
 * - `id` like "WAR-Q01" → `code: "WAR-Q01"`, `id: "war-q01"` (re-importing it updates that item)
 * - `title` → `catalog.title`
 * - `description` → `body.intro` (the line under the title)
 * - `image` → `catalog.photo`
 * - `interests` → `catalog.interests`
 * - `time` → `catalog.duration`, and `catalog.minutes` from its upper number
 * - `how_it_works` / `howItWorks` (up to 3 lines) → `catalog.howItWorks`
 * - a catalog without `meta`, `duration` or `vibes` gets them (duration from the minutes): Explore
 *   doesn't list an item without them
 */
export function normaliseImportItem(raw: unknown): unknown {
  if (!isObj(raw)) return raw;
  const o: Json = { ...raw };
  const catalog: Json = isObj(o.catalog) ? { ...o.catalog } : {};
  const body: Json = isObj(o.body) ? { ...o.body } : {};
  const take = (key: string) => {
    const v = o[key];
    delete o[key];
    return v;
  };
  if (typeof o.id === 'string' && SOURCE_ID.test(o.id) && (o.code === undefined || o.code === null)) {
    o.code = o.id;
    o.id = o.id.toLowerCase();
  }
  const title = take('title');
  if (typeof title === 'string' && catalog.title === undefined) catalog.title = title;
  const description = take('description');
  if (typeof description === 'string' && body.intro === undefined) body.intro = description;
  const image = take('image');
  if (typeof image === 'string' && catalog.photo === undefined) catalog.photo = image;
  const interests = take('interests');
  if (Array.isArray(interests) && catalog.interests === undefined) catalog.interests = interests;
  const time = take('time');
  if (typeof time === 'string' && catalog.duration === undefined) {
    catalog.duration = time;
    const m = minutesOf(time);
    if (m && catalog.minutes === undefined) catalog.minutes = m;
  }
  const how = take('how_it_works') ?? take('howItWorks');
  if (Array.isArray(how) && catalog.howItWorks === undefined)
    catalog.howItWorks = how
      .filter((x): x is string => typeof x === 'string')
      .map((x) => x.trim())
      .filter(Boolean);
  // Explore lists an item only with meta, duration and vibes (lib/listing.ts): filled when missing.
  if (Object.keys(catalog).length) o.catalog = withListingFields(catalog);
  if (Object.keys(body).length) o.body = body;
  return o;
}

export interface ImportRow {
  index: number;
  id: string;
  /** The item's code ("WAR-Q01"), if any: an existing item with this code is updated. */
  code: string | null;
  /** Data-entry file: in the entry but not carried into the item (content would be lost). */
  lost: string[];
  /** Data-entry file: not in the entry, filled in by the panel. */
  filled: string[];
  /** Data-entry file: the picture's file name, matched with the chosen images. */
  image: string | null;
  /** Data-entry file: the Explore category lines to link it to (owner, 7 Dec). */
  categoryLines?: CategoryLine[];
  title: string;
  pillar: string;
  kind: string;
  problems: string[];
  item: ContentImportItem | null;
}

export type ImportParse =
  | { ok: false; error: string }
  | {
      ok: true;
      rows: ImportRow[];
      dataEntry?: Pick<DataEntryParse, 'fileNotes' | 'categoryList' | 'blocking'>;
    };

/**
 * Accepts `[...]` or `{ items: [...] }` (the API body), at most 200 items, ids unique; or the
 * content team's data-entry file (`{ version, items: [{ id, template, content, … }] }`), converted
 * entry by entry first (lib/data-entry.ts).
 */
export function parseImport(value: unknown, ctx: DataEntryContext = {}): ImportParse {
  if (isDataEntryFile(value)) return parseDataEntry(value, ctx);
  const list = Array.isArray(value)
    ? value
    : value && typeof value === 'object' && Array.isArray((value as { items?: unknown }).items)
      ? (value as { items: unknown[] }).items
      : null;
  if (!list) return { ok: false, error: 'Expected a JSON array of items, or { "items": [...] }.' };
  if (list.length === 0) return { ok: false, error: 'The list is empty.' };
  if (list.length > 200) return { ok: false, error: `At most 200 items in one import (this has ${list.length}).` };
  const seen = new Set<string>();
  const rows = list.map((input, index): ImportRow => {
    const raw = normaliseImportItem(input);
    const r = importItemSchema.safeParse(raw);
    const o = (raw ?? {}) as Record<string, unknown>;
    const id = typeof o.id === 'string' ? o.id : '';
    const problems = r.success ? [] : r.error.issues.map((i) => i.message);
    if (id && seen.has(id)) problems.push('Listed twice in this import');
    seen.add(id);
    const code = typeof o.code === 'string' ? o.code : '';
    if (code && seen.has(`code:${code}`)) problems.push(`Code ${code} is listed twice in this import`);
    if (code) seen.add(`code:${code}`);
    const catalog = (o.catalog ?? {}) as Record<string, unknown>;
    return {
      index,
      id: id || `#${index + 1}`,
      code: typeof o.code === 'string' ? o.code : null,
      lost: [],
      filled: [],
      image: null,
      title: typeof catalog.title === 'string' ? catalog.title : '',
      pillar: String(o.pillar ?? ''),
      kind: String(o.kind ?? ''),
      problems,
      item: r.success && problems.length === 0 ? (r.data as ContentImportItem) : null,
    };
  });
  return { ok: true, rows };
}

function parseDataEntry(file: { items: unknown[] } & Record<string, unknown>, ctx: DataEntryContext): ImportParse {
  if (file.items.length > 200)
    return { ok: false, error: `At most 200 items in one import (this file has ${file.items.length}).` };
  const { rows, fileNotes, categoryList, blocking } = convertDataEntry(file, ctx);
  return {
    ok: true,
    dataEntry: { fileNotes, categoryList, blocking },
    rows: rows.map((r, index): ImportRow => {
      const checked = r.item ? importItemSchema.safeParse(r.item) : null;
      const problems = [
        ...r.problems,
        ...(checked && !checked.success ? checked.error.issues.map((i) => i.message) : []),
      ];
      return {
        index,
        id: r.item?.id ?? (r.sourceId.toLowerCase() || `#${index + 1}`),
        code: r.sourceId || null,
        title: r.title,
        pillar: r.item?.pillar ?? '',
        kind: r.item?.kind ?? '',
        problems,
        item: problems.length === 0 ? r.item : null,
        lost: r.lost,
        filled: r.filled,
        image: r.image,
        categoryLines: r.categoryLines,
      };
    }),
  };
}
