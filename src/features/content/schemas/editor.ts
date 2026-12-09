// The item editor's form model and its codec to and from a ContentSnapshot.
// Validation mirrors the server rules in ADMIN_API.md › Content (title 1..120, where ⊂ the five
// values and non-empty, minutes 1..10080, card text 1..1000 and ≤ 100 cards, step title 1..200 and
// body 1..1000 and ≤ 30 steps, type items need a deck with a `type`, Your turn and Card deck
// quizzes need a card). Keys the form does not edit are carried through untouched.
import { sentenceProblem } from '../lib/slots';
import { z } from 'zod';
import { parseJson } from '@/lib/json';
import { isSpicy, recipeCatalog, type CreateRecipe } from '../lib/limits';
import { parseStructuredDeck, structuredIssues } from '../lib/deck';
import { durationOfMinutes } from '../lib/listing';
import { WHERES, type ContentCard, type ContentSnapshot, type DoPlanStep } from '../api/types';

export const LIMITS = {
  title: 120,
  text: 1000,
  minutes: 7 * 24 * 60,
  cards: 100,
  steps: 30,
  stepTitle: 200,
  list: 30,
  snapshotBytes: 256 * 1024,
} as const;
export const VIBES = ['calm', 'romantic', 'playful', 'adventurous', 'social'] as const;
/** The backend's RANK_TAGS (content.ts): Explore ranking tags, lift only, never shown. */
export const RANK_TAGS = {
  occasion: ['anniversary', 'birthday', 'celebration', 'gift'],
  time: ['evening', 'weekend', 'late'],
  audience: ['women', 'men'],
} as const;
/**
 * Owner, 30 Nov (server `COUPLE_AUDIENCES`): `catalog.audience` is who can see an item. Two women or
 * two men shows it only to couples whose genders both match; no audience = all couples. The older
 * `women` / `men` lift values are still accepted and kept, never offered.
 */
export const COUPLE_AUDIENCES = ['two-women', 'two-men'] as const;
export const AUDIENCE_VALUES = [...COUPLE_AUDIENCES, ...RANK_TAGS.audience] as const;
/**
 * Owner, 6 Dec: "Who sees it: stage", by how long the couple has been together. Any combination;
 * none or all three = all couples, stored as no `catalog.stages`. A filter, like the audience.
 */
export const COUPLE_STAGES = ['0-1', '1-5', '5+'] as const;
export type CoupleStage = (typeof COUPLE_STAGES)[number];
/** The stored stages: the ticked ones in order, or none when every stage is ticked. */
export function stagesValue(ticked: readonly string[]): CoupleStage[] {
  const out = COUPLE_STAGES.filter((s) => ticked.includes(s));
  return out.length === COUPLE_STAGES.length ? [] : out;
}
export const STAGE_LABEL: Record<CoupleStage, string> = {
  '0-1': '0 to 1 year',
  '1-5': '1 to 5 years',
  '5+': '5+ years',
};
export const STAGE_HELP =
  'How long the couple has been together. Tick any that fit; all three, or none, means all couples. Couples at another stage never see it.';
export const AUDIENCE_HELP =
  'Who can see it. Two women or Two men shows only to couples whose genders both match; All couples shows to everyone.';
/** Owner, 30 Nov: the Warm-up world (Quiz and Play) lists items through `catalog.alsoIn`. */
export const WARM_UP = 'warm-up';
export const WARM_UP_HELP = 'Shows in Warm-up for couples together 0 to 1 year. It stays in its own world too.';
export const PLAY_VALUES = ['one-phone', 'two-phones'] as const;
export const HOW_YOU_PLAY = ['One phone', 'Two phones'] as const;

type Json = Record<string, unknown>;

const text = (max: number = LIMITS.text) => z.string().max(max, `At most ${max} characters.`);
const list = (max = LIMITS.cards) => z.array(z.string().trim().min(1).max(LIMITS.text)).max(max);

/* ---------- Form schemas ---------- */

export const cardFormSchema = z.object({
  text: z.string().trim().min(1, 'Card text is required.').max(LIMITS.text, `At most ${LIMITS.text} characters.`),
  intro: text(),
  secondary: z.enum(['Everyday', 'Sensitive']).nullable(),
  followUp: text(),
  softCheck: z.boolean(),
  early: z.boolean(),
  pick: list(),
  label: text(),
  scale: z
    .object({ min: z.number().int(), max: z.number().int(), low: text(), high: text() })
    .refine((s) => s.max > s.min, { message: 'Max must be above min.', path: ['max'] })
    .nullable(),
  item: z.object({ title: text(), line: text() }).nullable(),
  items: list(),
  list: list(),
  /** The card as loaded (keys the form does not edit, and the empty values it had). */
  orig: z.record(z.string(), z.unknown()),
});
export type CardForm = z.infer<typeof cardFormSchema>;

export const stepFormSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Step title is required.')
    .max(LIMITS.stepTitle, `At most ${LIMITS.stepTitle} characters.`),
  body: z.string().trim().min(1, 'Step text is required.').max(LIMITS.text, `At most ${LIMITS.text} characters.`),
  minutes: z.number().int().min(1).max(LIMITS.minutes).nullable(),
  swapAt: z.number().int().min(1).max(LIMITS.minutes).nullable(),
  lead: text(),
  swap: z.object({ verb: text(80), verbIng: text(80), object: text(120) }).nullable(),
  orig: z.record(z.string(), z.unknown()),
});
export type StepForm = z.infer<typeof stepFormSchema>;

/**
 * Content order (catalog.order, owner 1 Dec): the content team's order within an Explore tab, and
 * among Cook together recipes that suit a couple equally. Whole numbers, lower first, optional.
 * Visibility rules, the couple's filters and their preferences keep coming first (ADMIN_API.md › Content order).
 */
export const CONTENT_ORDER = { min: 1, max: 9999 } as const;
export const CONTENT_ORDER_HELP =
  'Optional. Lower numbers show first in this item’s Explore tab. Empty = after the numbered items. Who can see it, the couple’s filters and their preferences still come first.';
export const RECIPE_ORDER_HELP =
  'Optional. Lower numbers show first in the Explore tab and when two recipes suit a couple equally. Empty = after the numbered recipes. The couple’s diet, things to avoid and preferences still come first.';

/** How it works (owner, 2 Dec): at most 3 lines of 60 characters, shown as the detail page's 3 lines. */
/** Owner D11 (9 Dec): what happens to an item in Explore once it is in Plans or done. */
export const EXPLORE_STAYS = ['always', 'untilDone'] as const;
export type ExploreStay = (typeof EXPLORE_STAYS)[number];
/** Do games on a game board: replayed, scores in Our league (same list as the API, libs/common explore-stay.ts). */
export const DO_GAME_BOARDS: readonly string[] = ['rock-paper-scissors', 'beat-the-clock', 'pick-a-card', 'scratch-and-do', 'spin-and-play', 'date-slots', 'act-it-out', 'draw-it'];
/**
 * The default when the item has no setting (the API's rule): Play games and Do games on a game board
 * always stay; quizzes, Cook together, at-home ideas, outings and venues move to Past plans after done.
 */
export function exploreStayDefault(i: { pillar?: string | null; kind?: string | null; screen?: unknown; deckType?: unknown }): ExploreStay {
  if (i.pillar === 'play' || i.kind?.startsWith('play')) return 'always';
  return [i.screen, i.deckType].some((x) => typeof x === 'string' && DO_GAME_BOARDS.includes(x)) ? 'always' : 'untilDone';
}

export const HOW_IT_WORKS = { lines: 3, line: 60 } as const;
export const HOW_IT_WORKS_HELP =
  'Optional. Up to 3 short steps, one line each, shown as the 3 How it works lines on the detail page. Empty: the app shows the template’s own steps.';

export const catalogFormSchema = z.object({
  title: z.string().trim().min(1, 'Title is required.').max(LIMITS.title, `At most ${LIMITS.title} characters.`),
  meta: text(200),
  emoji: text(16),
  /** The item's picture (owner, 1 Dec): the address an upload returned, or empty for none. */
  photo: z.string().trim().max(500),
  where: z.array(z.enum(WHERES)).min(1, 'Pick at least one place.'),
  category: z.string().trim().min(1, 'Category is required.').max(40),
  sub: text(),
  minutes: z
    .number({ error: 'Minutes is required.' })
    .int('A whole number.')
    .min(1, 'At least 1 minute.')
    .max(LIMITS.minutes, `At most ${LIMITS.minutes} (a week).`),
  duration: text(),
  vibes: z.array(z.string()),
  play: z.string().nullable(),
  only: z.enum(['spicy', 'kids', 'ld', 'opt-in']).nullable(),
  price: z.number().min(0, 'Not below 0.').nullable(),
  /** Every item (owner, 1 Dec; ADMIN_API.md › Content order): the content team's order, empty = none. */
  order: z
    .number()
    .int('A whole number from 1 to 9999.')
    .min(CONTENT_ORDER.min, 'A whole number from 1 to 9999.')
    .max(CONTENT_ORDER.max, 'A whole number from 1 to 9999.')
    .nullable(),
  sensitive: z.boolean(),
  /** Explore ranking tags (owner, 24 Nov; ADMIN_API.md › Content › Validation): one value each, or none. */
  occasion: z.enum(RANK_TAGS.occasion).nullable(),
  /** The app's onboarding interests or whole groups (owner, 2 Dec): Explore ranks the item higher for couples who picked them. */
  interests: z.array(z.string().trim().min(1).max(40)).max(12, 'At most 12 interests.'),
  /** Explore categories (owner, 7 Dec), by id; the first of a tab is the main one there. */
  categories: z.array(z.string()).max(24, 'At most 24 categories.'),
  /** How it works (owner, 2 Dec): up to 3 one-line steps the detail page shows; empty = the template's own. */
  howItWorks: z
    .array(
      z
        .string()
        .trim()
        .max(HOW_IT_WORKS.line, `At most ${HOW_IT_WORKS.line} characters.`)
        .refine((x) => !/[\r\n]/.test(x), 'One line.'),
    )
    .max(HOW_IT_WORKS.lines, `At most ${HOW_IT_WORKS.lines} lines.`)
    .refine(
      (l) => {
        const filled = l.map((x) => x.trim().toLowerCase()).filter(Boolean);
        return new Set(filled).size === filled.length;
      },
      { message: 'Each line only once.' },
    ),
  /**
   * Owner D11 (9 Dec): `always` = stays in Explore after Add to Plans and once done ("Always show in
   * Explore"); `untilDone` = moves to Plans and Past plans. null = the default for its type (exploreStayDefault).
   */
  explore: z.enum(EXPLORE_STAYS).nullable(),
  /** `light`: a game with no Spicy version that sits in the Spicy world plays its light board (owner, 2 Dec). */
  skin: z.enum(['light']).nullable(),
  time: z.enum(RANK_TAGS.time).nullable(),
  audience: z.enum(AUDIENCE_VALUES).nullable(),
  /** Couple stages who see it (owner, 6 Dec); empty = all couples. */
  stages: z.array(z.enum(COUPLE_STAGES)),
  /** Other worlds on the item's own tab (`alsoIn`): Warm-up, and extra worlds the entry flow ticks. */
  alsoIn: z.array(z.string().trim().min(1).max(40)),
  /** Other Explore tabs the item shows on (owner, 23 Nov): at most 2, never its own tab. */
  alsoPillars: z
    .array(
      z.object({
        pillar: z.enum(['quiz', 'play', 'do']),
        category: z.string().trim().min(1, 'Pick the tile on that tab.').max(40, 'At most 40 characters.'),
        sub: z.string().trim().max(60, 'At most 60 characters.'),
      }),
    )
    .max(2, 'At most two extra tabs.')
    .refine((l) => new Set(l.map((x) => x.pillar)).size === l.length, { message: 'Each tab only once.' }),
});
export type CatalogForm = z.infer<typeof catalogFormSchema>;

export const bodyFormSchema = z.object({
  intro: text(),
  howYouPlay: z.string().nullable(),
  howItPlays: text(),
  how: text(),
  safety: text(),
  followUp: text(),
  need: z.array(z.string().trim().min(1).max(200)).max(LIMITS.list),
  cards: z.array(cardFormSchema).max(LIMITS.cards, `At most ${LIMITS.cards} cards.`),
  steps: z.array(stepFormSchema).max(LIMITS.steps, `At most ${LIMITS.steps} steps.`),
  /** body.deck as JSON text (advanced). Empty = no deck. */
  deckText: z.string(),
});

/** The whole editor form, checked against the item's kind. */
export const editorSchema = (kind: string) =>
  z
    .object({
      catalog: catalogFormSchema,
      body: bodyFormSchema,
      /** Snapshot as loaded (unknown keys and empty values to keep). */
      base: z.custom<ContentSnapshot>(),
      /**
       * Template mode: the board this item plays (ADMIN_API.md › Content panel limits) and how it
       * lands on it. The Content tab edits `raw` (the body in the template's shape) instead of the
       * cards / steps / deck fields. Null: an item that fits no template (the older editor).
       */
      template: z.string().nullable(),
      recipe: z.custom<CreateRecipe | null>(),
      raw: z.record(z.string(), z.unknown()),
    })
    .superRefine((v, ctx) => {
      if (v.template) {
        for (const p of rawIssues(v.raw, kind))
          ctx.addIssue({ code: 'custom', path: ['raw', ...p.path], message: p.message });
        return;
      }
      const deck = deckIssues(
        v.body.deckText,
        kind.startsWith('type-'),
        v.body.cards.map((c) => c.text),
      );
      if (deck) ctx.addIssue({ code: 'custom', path: ['body', 'deckText'], message: deck });
      if ((kind === 'quiz-turn' || kind === 'quiz-deck') && v.body.cards.length === 0) {
        ctx.addIssue({ code: 'custom', path: ['body', 'cards'], message: 'This kind plays cards: add at least one.' });
      }
    });
export type EditorValues = z.infer<ReturnType<typeof editorSchema>>;

/**
 * The first deck problem that blocks saving, or null. `cards` = the item's card texts: Round 4
 * boards (Fill the blank, You or Me) play the body cards with the deck's settings.
 */
export function deckIssues(deckText: string, required: boolean, cards: readonly string[] = []): string | null {
  if (!deckText.trim()) return required ? 'Type items play a deck: add one with a "type".' : null;
  const parsed = parseJson(deckText);
  if (!parsed.ok)
    return `Deck is not valid JSON${parsed.line ? ` (line ${parsed.line}, column ${parsed.column})` : ''}.`;
  const v = parsed.value;
  if (!v || typeof v !== 'object' || Array.isArray(v)) return 'The deck must be an object.';
  if (typeof (v as Json).type !== 'string') return 'The deck needs a "type" (for example "V-YNM").';
  void cards;
  const structured = parseStructuredDeck(deckText);
  return structured ? structuredIssues(structured) : null;
}

/**
 * What the server refuses on save (400 INVALID_CONTENT, ADMIN_API.md › Content › Validation), on a
 * template body: card text 1..1000 (≤ 100 cards), step title 1..200 and body 1..1000 (≤ 30 steps),
 * every other string ≤ 1000, type items need a deck type, Your turn and Card deck quizzes a card.
 * Content limits never block a save: they show as errors and advice next to each field.
 */
/**
 * Never have I ever (owner, 30 Nov): a statement's own answers come as a pair, both or neither
 * (neither: the app's Never / I have). Checked live while typing, and again on save.
 */
/** Deck lists whose entries can carry optional one-line extras (owner, 30 Nov and 2 Dec). */
const OPTIONAL_LINE_LISTS = ['statements', 'questions', 'prompts', 'challenges'] as const;
const OPTIONAL_LINE_KEYS = ['left', 'right', 'overline', 'helper', 'rule'] as const;

export function answerPairIssues(raw: Json): { path: (string | number)[]; message: string }[] {
  const out: { path: (string | number)[]; message: string }[] = [];
  const statements = isObj(raw.deck) && Array.isArray(raw.deck.statements) ? raw.deck.statements : null;
  statements?.forEach((st, i) => {
    if (!isObj(st)) return;
    const l = typeof st.left === 'string' ? st.left.trim() : '';
    const r = typeof st.right === 'string' ? st.right.trim() : '';
    if (l && !r)
      out.push({
        path: ['deck', 'statements', i, 'right'],
        message: 'Add the right answer too, or clear the left one.',
      });
    if (r && !l)
      out.push({
        path: ['deck', 'statements', i, 'left'],
        message: 'Add the left answer too, or clear the right one.',
      });
  });
  return out;
}

/** Slots' result sentence (owner, 7 Dec): {1}, {2} and {3} each at least once, nothing else in braces. */
export function slotsSentenceIssues(raw: Json): { path: (string | number)[]; message: string }[] {
  const t = isObj(raw.deck) && raw.deck.type === 'date-slots' ? raw.deck.template : undefined;
  const problem = typeof t === 'string' ? sentenceProblem(t) : null;
  return problem ? [{ path: ['deck', 'template'], message: problem }] : [];
}

export function rawIssues(raw: Json, kind: string): { path: (string | number)[]; message: string }[] {
  const out: { path: (string | number)[]; message: string }[] = [];
  const cards = Array.isArray(raw.cards) ? raw.cards : null;
  if ((kind === 'quiz-turn' || kind === 'quiz-deck') && !cards?.length)
    out.push({ path: ['cards'], message: 'Add at least one card to save (the server needs one).' });
  if (cards && cards.length > LIMITS.cards) out.push({ path: ['cards'], message: `At most ${LIMITS.cards} cards.` });
  cards?.forEach((c, i) => {
    const t = isObj(c) ? c.text : c;
    if (isObj(c) && (typeof t !== 'string' || !t.trim()))
      out.push({ path: ['cards', i, 'text'], message: 'Card text is required to save.' });
  });
  const steps = Array.isArray(raw.steps) ? raw.steps : null;
  if (steps && steps.length > LIMITS.steps) out.push({ path: ['steps'], message: `At most ${LIMITS.steps} steps.` });
  steps?.forEach((st, i) => {
    const o = isObj(st) ? st : {};
    if (typeof o.title !== 'string' || !o.title.trim())
      out.push({ path: ['steps', i, 'title'], message: 'Step title is required to save.' });
    else if (o.title.length > LIMITS.stepTitle)
      out.push({ path: ['steps', i, 'title'], message: `At most ${LIMITS.stepTitle} characters.` });
    const b = typeof o.body === 'string' ? o.body : typeof o.text === 'string' ? o.text : '';
    if (!b.trim()) out.push({ path: ['steps', i, 'body'], message: 'Step text is required to save.' });
  });
  if (kind.startsWith('type-') && !(isObj(raw.deck) && typeof raw.deck.type === 'string'))
    out.push({ path: ['deck'], message: 'Type items play a deck with a "type".' });
  out.push(...answerPairIssues(raw), ...slotsSentenceIssues(raw));
  const walk = (v: unknown, path: (string | number)[]) => {
    if (typeof v === 'string' && v.length > LIMITS.text)
      out.push({ path, message: `At most ${LIMITS.text} characters.` });
    else if (Array.isArray(v)) v.forEach((x, i) => walk(x, [...path, i]));
    else if (isObj(v)) for (const [k, x] of Object.entries(v)) walk(x, [...path, k]);
  };
  walk(raw, []);
  return out;
}

/** Fill the blank: a card's before / after, from its text split at the blank (null when there is none). */
export function splitBlank(text: string): { before: string; after: string } | null {
  const i = text.indexOf('___');
  if (i < 0) return null;
  return { before: text.slice(0, i).trim(), after: text.slice(i + 3).trim() };
}

/* ---------- Codec ---------- */

const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const isObj = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v);

/** An empty form value: keep what the base had for that key (if it was empty too), else drop it. */
function put(out: Json, base: Json, key: string, value: unknown, isEmpty: boolean) {
  if (!isEmpty) out[key] = value;
  else if (key in base && isEmptyValue(base[key])) out[key] = base[key];
}
const isEmptyValue = (v: unknown) =>
  v === null || v === undefined || v === '' || v === false || (Array.isArray(v) && v.length === 0);

const CARD_KEYS = [
  'text',
  'intro',
  'secondary',
  'followUp',
  'softCheck',
  'early',
  'pick',
  'label',
  'scale',
  'item',
  'items',
  'list',
];
const STEP_KEYS = ['title', 'body', 'minutes', 'swapAt', 'lead', 'swap'];
const CATALOG_KEYS = [
  'occasion',
  'interests',
  'categories',
  'howItWorks',
  'explore',
  'skin',
  'time',
  'audience',
  'stages',
  'alsoPillars',
  'alsoIn',
  'title',
  'meta',
  'emoji',
  'photo',
  'where',
  'category',
  'sub',
  'minutes',
  'duration',
  'vibes',
  'play',
  'only',
  'price',
  'order',
  'sensitive',
];
const BODY_KEYS = ['intro', 'howYouPlay', 'howItPlays', 'how', 'safety', 'followUp', 'need', 'cards', 'steps', 'deck'];

/**
 * Merges the edited keys into the base object keeping the base's key order (the server compares
 * snapshots as JSON, so a reordered card would read as changed). Managed keys missing from
 * `edited` were cleared and are dropped; other base keys pass through; new keys go last.
 */
function ordered(base: Json, edited: Json, managed: string[]): Json {
  const out: Json = {};
  for (const k of Object.keys(base)) {
    if (k in edited) out[k] = edited[k];
    else if (!managed.includes(k)) out[k] = base[k];
  }
  for (const k of Object.keys(edited)) if (!(k in out)) out[k] = edited[k];
  return out;
}

export function cardToForm(c: ContentCard | Json): CardForm {
  const scale = isObj(c.scale) ? c.scale : null;
  const item = isObj(c.item) ? c.item : null;
  return {
    text: str(c.text),
    intro: str(c.intro),
    secondary: c.secondary === 'Everyday' || c.secondary === 'Sensitive' ? c.secondary : null,
    followUp: str(c.followUp),
    softCheck: c.softCheck === true,
    early: c.early === true,
    pick: strs(c.pick),
    label: str(c.label),
    scale: scale
      ? { min: num(scale.min) ?? 1, max: num(scale.max) ?? 5, low: str(scale.low), high: str(scale.high) }
      : null,
    item: item ? { title: str(item.title), line: str(item.line) } : null,
    items: strs(c.items),
    list: strs(c.list),
    orig: { ...c },
  };
}

export function cardFromForm(f: CardForm): ContentCard {
  const base = f.orig ?? {};
  const out: Json = {};
  // Keep the original key order where the card had the key; new keys follow.
  out.text = f.text.trim();
  put(out, base, 'intro', f.intro, !f.intro);
  put(out, base, 'secondary', f.secondary, !f.secondary);
  put(out, base, 'followUp', f.followUp, !f.followUp);
  put(out, base, 'softCheck', true, !f.softCheck);
  put(out, base, 'early', true, !f.early);
  put(out, base, 'pick', f.pick, f.pick.length === 0);
  put(out, base, 'label', f.label, !f.label);
  if (f.scale) out.scale = { ...(isObj(base.scale) ? base.scale : {}), ...f.scale };
  if (f.item) {
    const item: Json = { ...(isObj(base.item) ? base.item : {}), title: f.item.title };
    if (f.item.line) item.line = f.item.line;
    else delete item.line;
    out.item = item;
  }
  put(out, base, 'items', f.items, f.items.length === 0);
  put(out, base, 'list', f.list, f.list.length === 0);
  return ordered(base, out, CARD_KEYS) as ContentCard;
}

export function stepToForm(s: DoPlanStep | Json): StepForm {
  const swap = isObj(s.swap) ? s.swap : null;
  return {
    title: str(s.title),
    body: str(s.body),
    minutes: num(s.minutes),
    swapAt: num(s.swapAt),
    lead: str(s.lead),
    swap: swap ? { verb: str(swap.verb), verbIng: str(swap.verbIng), object: str(swap.object) } : null,
    orig: { ...s },
  };
}

export function stepFromForm(f: StepForm): DoPlanStep {
  const base = f.orig ?? {};
  const out: Json = { title: f.title.trim(), body: f.body.trim() };
  put(out, base, 'minutes', f.minutes, f.minutes == null);
  put(out, base, 'swapAt', f.swapAt, f.swapAt == null);
  put(out, base, 'lead', f.lead, !f.lead);
  if (f.swap) out.swap = { ...(isObj(base.swap) ? base.swap : {}), ...f.swap };
  return ordered(base, out, STEP_KEYS) as DoPlanStep;
}

export function snapshotToForm(
  s: ContentSnapshot,
): Pick<EditorValues, 'catalog' | 'body' | 'base' | 'template' | 'recipe' | 'raw'> {
  const c = s.catalog ?? ({} as Json);
  const b = s.body ?? {};
  return {
    catalog: {
      title: str(c.title),
      meta: str(c.meta),
      emoji: str(c.emoji),
      photo: str(c.photo),
      where: strs(c.where).filter((w): w is (typeof WHERES)[number] => (WHERES as readonly string[]).includes(w)),
      category: str(c.category),
      sub: str(c.sub),
      minutes: num(c.minutes) ?? 0,
      duration: str(c.duration),
      vibes: strs(c.vibes),
      play: typeof c.play === 'string' ? c.play : null,
      only: c.only === 'spicy' || c.only === 'kids' || c.only === 'ld' || c.only === 'opt-in' ? c.only : null,
      price: num(c.price),
      order: num(c.order),
      sensitive: c.sensitive === true,
      occasion: (RANK_TAGS.occasion as readonly string[]).includes(str(c.occasion))
        ? (c.occasion as CatalogForm['occasion'])
        : null,
      interests: strs(c.interests),
      categories: strs(c.categories),
      howItWorks: strs(c.howItWorks),
      explore: c.explore === 'always' || c.explore === 'untilDone' ? c.explore : null,
      skin: c.skin === 'light' ? 'light' : null,
      time: (RANK_TAGS.time as readonly string[]).includes(str(c.time)) ? (c.time as CatalogForm['time']) : null,
      audience: (AUDIENCE_VALUES as readonly string[]).includes(str(c.audience))
        ? (c.audience as CatalogForm['audience'])
        : null,
      stages: COUPLE_STAGES.filter((x) => strs(c.stages).includes(x)),
      alsoIn: strs(c.alsoIn),
      alsoPillars: (Array.isArray(c.alsoPillars) ? c.alsoPillars : []).filter(isObj).map((x) => ({
        pillar: (x.pillar === 'quiz' || x.pillar === 'play' || x.pillar === 'do' ? x.pillar : 'do') as
          'quiz' | 'play' | 'do',
        category: str(x.category),
        sub: str(x.sub),
      })),
    },
    body: {
      intro: str(b.intro),
      howYouPlay: typeof b.howYouPlay === 'string' ? b.howYouPlay : null,
      howItPlays: str(b.howItPlays),
      how: str(b.how),
      safety: str(b.safety),
      followUp: str(b.followUp),
      need: strs(b.need),
      cards: Array.isArray(b.cards) ? b.cards.map(cardToForm) : [],
      steps: Array.isArray(b.steps) ? b.steps.map(stepToForm) : [],
      deckText: isObj(b.deck) ? JSON.stringify(b.deck, null, 2) : '',
    },
    base: s,
    template: null,
    recipe: null,
    raw: { ...b },
  };
}

/** Builds the snapshot to save. Unchanged fields come out exactly as they went in. */
export function formToSnapshot(
  v: Pick<EditorValues, 'catalog' | 'body' | 'base'> & Partial<Pick<EditorValues, 'template' | 'recipe' | 'raw'>>,
): ContentSnapshot {
  const bc = (v.base?.catalog ?? {}) as Json;
  const bb = (v.base?.body ?? {}) as Json;
  const c = v.catalog;
  const catalog: Json = {};
  catalog.title = c.title.trim();
  // meta, duration and vibes are always saved: Explore doesn't list an item without them (lib/listing.ts).
  catalog.meta = c.meta ?? '';
  put(catalog, bc, 'emoji', c.emoji, !c.emoji);
  put(catalog, bc, 'photo', c.photo?.trim(), !c.photo?.trim());
  catalog.where = c.where;
  catalog.category = c.category;
  put(catalog, bc, 'sub', c.sub, !c.sub);
  catalog.minutes = c.minutes;
  catalog.duration = c.duration?.trim() ? c.duration : durationOfMinutes(c.minutes);
  catalog.vibes = c.vibes;
  put(catalog, bc, 'play', c.play, !c.play);
  put(catalog, bc, 'only', c.only, !c.only);
  put(catalog, bc, 'price', c.price, c.price == null);
  put(catalog, bc, 'order', c.order, c.order == null);
  put(catalog, bc, 'sensitive', true, !c.sensitive);
  put(catalog, bc, 'occasion', c.occasion, !c.occasion);
  put(catalog, bc, 'interests', c.interests, c.interests.length === 0);
  const cats = c.categories ?? [];
  put(catalog, bc, 'categories', cats, cats.length === 0);
  const how = (c.howItWorks ?? []).map((x) => x.trim()).filter(Boolean);
  put(catalog, bc, 'howItWorks', how, how.length === 0);
  put(catalog, bc, 'explore', c.explore, !c.explore);
  put(catalog, bc, 'skin', c.skin, !c.skin);
  put(catalog, bc, 'time', c.time, !c.time);
  put(catalog, bc, 'audience', c.audience, !c.audience);
  const stages = stagesValue(c.stages ?? []);
  put(catalog, bc, 'stages', stages, stages.length === 0);
  put(catalog, bc, 'alsoIn', c.alsoIn, !c.alsoIn?.length);
  const also = (c.alsoPillars ?? []).map((x) => ({
    pillar: x.pillar,
    category: x.category.trim(),
    ...(x.sub.trim() ? { sub: x.sub.trim() } : {}),
  }));
  put(catalog, bc, 'alsoPillars', also, also.length === 0);

  if (v.template && v.raw) {
    // Template mode: the body exactly as the template form left it, with the markers that keep it
    // on its board (deck type, screen, sub) put back, and Fill the blank halves in step with the text.
    const recipe = v.recipe ?? null;
    if (recipe) Object.assign(catalog, recipeCatalog(recipe, isSpicy(catalog)));
    let raw: Json = v.raw;
    if (recipe?.deckType) raw = { ...raw, deck: { ...(isObj(raw.deck) ? raw.deck : {}), type: recipe.deckType } };
    // Optional lines on a deck's entries are left out when blank: Never have I ever's own answers
    // (the app uses Never / I have) and top line, a question's helper line, a challenge's rule line.
    if (isObj(raw.deck)) {
      const deck: Json = { ...raw.deck };
      for (const list of OPTIONAL_LINE_LISTS)
        if (Array.isArray(deck[list]))
          deck[list] = (deck[list] as unknown[]).map((st) => {
            if (!isObj(st)) return st;
            const out: Json = { ...st };
            for (const k of OPTIONAL_LINE_KEYS)
              if (typeof out[k] === 'string') {
                const v = (out[k] as string).trim();
                if (v) out[k] = v;
                else delete out[k];
              }
            return out;
          });
      // Slots' result sentence: blank means the app's own, so it's left out.
      if (typeof deck.template === 'string') {
        const t = deck.template.trim();
        if (t) deck.template = t;
        else delete deck.template;
      }
      raw = { ...raw, deck };
    }
    if (Array.isArray(raw.cards))
      raw = {
        ...raw,
        cards: raw.cards.map((card) => {
          if (!isObj(card) || typeof card.text !== 'string' || !('before' in card || 'after' in card)) return card;
          const halves = splitBlank(card.text);
          return halves ? { ...card, ...halves } : card;
        }),
      };
    return {
      catalog: ordered(bc, catalog, [
        ...CATALOG_KEYS,
        ...Object.keys(recipe?.catalog ?? {}),
      ]) as ContentSnapshot['catalog'],
      body: raw,
    };
  }

  const b = v.body;
  const body: Json = {};
  put(body, bb, 'intro', b.intro, !b.intro);
  put(body, bb, 'howYouPlay', b.howYouPlay, !b.howYouPlay);
  put(body, bb, 'howItPlays', b.howItPlays, !b.howItPlays);
  put(body, bb, 'how', b.how, !b.how);
  put(body, bb, 'safety', b.safety, !b.safety);
  put(body, bb, 'followUp', b.followUp, !b.followUp);
  put(body, bb, 'need', b.need, b.need.length === 0);
  const cards = b.cards.map(cardFromForm);
  put(body, bb, 'cards', cards, b.cards.length === 0);
  put(body, bb, 'steps', b.steps.map(stepFromForm), b.steps.length === 0);
  if (b.deckText.trim()) {
    const parsed = parseJson(b.deckText);
    if (parsed.ok && isObj(parsed.value)) body.deck = parsed.value;
  }
  return {
    catalog: ordered(bc, catalog, CATALOG_KEYS) as ContentSnapshot['catalog'],
    body: ordered(bb, body, BODY_KEYS),
  };
}

export const emptyCard = (): CardForm => cardToForm({ text: '' });
export const emptyStep = (): StepForm => stepToForm({ title: '', body: '' });

/** Bytes of the snapshot as JSON (server limit 256 KB). */
export const snapshotBytes = (s: ContentSnapshot) => new TextEncoder().encode(JSON.stringify(s)).length;
