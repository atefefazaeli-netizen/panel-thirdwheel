// The content team's data-entry file (owner, 2 Dec: "Thirdwheel_DataEntry_Batch1.json", version v1):
// `{ version, batch, worlds, how_it_works, items: [...] }`, one entry per item with the guide's own
// words (world and category labels, template and variant names, skin "normal" / "spicy") and the
// template's content under `content`. This turns each entry into a ContentImportItem the import
// endpoint takes, and says, entry by entry, what it couldn't carry or had to fill in.
//
// Pure: no network. The import page adds the pictures (matched by file name) and the server check.

import {
  ALL_WORLDS as ALL_SCOPE,
  CATEGORY_NAME_MAX,
  findCategory,
  CATEGORY_LINKS_MAX,
  itemWorlds,
  lineOf,
  parseLine,
  sameLine,
  scopeLabel,
  TAB_NAME,
  type CategoryLine,
  type ExploreCategory,
} from './categories';
import { sentenceProblem, sentenceToStored } from './slots';
import type { ContentImportItem, InterestCatalog } from '../api/types';
import {
  defaultWhere,
  ENTRY_TEMPLATES,
  filterFields,
  metaLine,
  minutesOf,
  onlyFor,
  homeFor,
  kindFor,
  picksGameTabs,
  placementCatalog,
  QUIZ_WORLDS,
  SPICY_WORLD,
  storedHome,
  timing,
  variantsFor,
  WARM_UP_WORLD,
  type EntryTemplate,
  type PlacementChoice,
  type Skin,
  type Tab,
  type World,
} from './entry';
import { interestValues } from './interests';
import { durationOfMinutes, withListingFields } from './listing';
import { stagesValue, type CoupleStage } from '../schemas/editor';
import { itemCount, recipeCatalog, recipeOf, templateOf, type ContentLimitsSpec } from './limits';

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const strList = (v: unknown) => (Array.isArray(v) ? v.map(str).filter(Boolean) : []);
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** A data-entry file: an object whose `items` carry a `template` and `content` each. */
export function isDataEntryFile(v: unknown): v is { items: unknown[] } & Json {
  return (
    isObj(v) &&
    Array.isArray(v.items) &&
    v.items.length > 0 &&
    v.items.every((i) => isObj(i) && typeof i.template === 'string' && 'content' in i)
  );
}

export interface DataEntryRow {
  /** The entry's own id ("WAR-Q08"). */
  sourceId: string;
  title: string;
  /** The API template it lands on ("never-have-i-ever"), when known. */
  template: string | null;
  item: ContentImportItem | null;
  /** Can't be imported as it is. */
  problems: string[];
  /** In the entry but not carried into the item: content would be lost. */
  lost: string[];
  /** Not in the entry: the panel filled it in (the item is complete, but check it). */
  filled: string[];
  /** The picture's file name ("WAR-Q08.png"), to match with the chosen images. */
  image: string | null;
  /** Its `categories` lines (owner, 7 Dec), read; the import page links the item to each. */
  categoryLines: CategoryLine[];
  /** Lines refused for their tab or world, with the problem given: an unknown one is reported as unknown. */
  misplacedLines?: { line: CategoryLine; problem: string }[];
}

export interface DataEntryParse {
  rows: DataEntryRow[];
  /** About the file as a whole (blocks it doesn't import). */
  fileNotes: string[];
  /** The pack's `category_list` (owner, 7 Dec): created first, in this order. */
  categoryList: (CategoryLine & { order: number })[];
  /** Stops the whole import: a bad `category_list`, or a line no category matches (never created). */
  blocking: string[];
}

export interface DataEntryContext {
  spec?: ContentLimitsSpec;
  interests?: InterestCatalog;
  /** The server's Explore categories; absent when it has none yet. */
  categories?: readonly ExploreCategory[];
}

/* ---------- Template, skin, world ---------- */

const SKIN: Record<string, Skin> = { normal: 'light', light: 'light', spicy: 'spicy' };

function templateFor(e: Json, skin: Skin, spec?: ContentLimitsSpec): { et: EntryTemplate; template: string } | string {
  const name = str(e.template);
  const et = ENTRY_TEMPLATES.find((t) => same(t.name, name));
  if (!et) return `Template “${name}” isn’t one of the content guide’s templates.`;
  const ways = variantsFor(et, skin, spec);
  if (!ways.length) return `${et.name} has no ${skin === 'spicy' ? 'Spicy' : 'light'} version.`;
  const variant = str(e.variant);
  // A named way to play (Partner picks, Act It Out); anything else (blank, "Custom answers") is the default.
  const way = (variant && ways.find((w) => w.variant && same(w.variant, variant))) || ways[0]!;
  if (variant && ways.some((w) => w.variant) && !ways.some((w) => w.variant && same(w.variant, variant)))
    return `${et.name} has no “${variant}” way to play (${ways.map((w) => w.variant).join(' or ')}).`;
  return { et, template: way.template };
}

const ALL_WORLDS: readonly World[] = [WARM_UP_WORLD, ...QUIZ_WORLDS, SPICY_WORLD];
const worldOf = (label: string) => ALL_WORLDS.find((w) => same(w.label, label) || same(w.id, label)) ?? null;
const catOf = (w: World, label: string) => w.cats.find((c) => same(c.label, label) || same(c.key, label)) ?? null;

/* ---------- Content, template by template ---------- */

interface Built {
  body: Json;
  lost: string[];
  filled: string[];
  problems: string[];
}

const lines = (key: string, v: unknown) => (Array.isArray(v) ? v : []).map((x, i) => ({ x, at: `${key}[${i}]` }));
const words = (v: unknown) =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').map((x) => x.trim()) : [];
const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/** Keys of `content` each template reads; anything else with a value is reported as lost. */
const READS: Record<string, string[]> = {
  'pick-one': ['questions'],
  'fill-the-blank': ['statements', 'answers'],
  'hold-the-heart': ['statements', 'answers'],
  'swipe-to-choose': ['questions'],
  'spin-the-bottle': ['questions'],
  'never-have-i-ever': ['cards'],
  'open-answer': ['prompts'],
  'partner-picks': ['prompts', 'ending'],
  'pick-a-card': ['rounds'],
  'act-it-out': ['words_to_act', 'seconds'],
  'scratch-and-do': ['dares'],
  'spin-and-play': ['slices'],
  'date-slots': ['reels', 'reel_labels', 'result_line', 'sentence'],
  'beat-the-clock': ['seconds', 'challenges'],
  'draw-it': ['words'],
  'rock-paper-scissors': [],
};

const ENDINGS: Record<string, string> = {
  favourite: 'favourite',
  'pick a favourite': 'favourite',
  lie: 'lie',
  'pick the lie': 'lie',
  rule: 'rule',
  'pick one rule': 'rule',
  'pick a rule': 'rule',
};
const WHO_LINE = /^who[’']s more likely to\b/i;

function buildBody(template: string, deckType: string | undefined, c: Json, skin: Skin): Built {
  const lost: string[] = [];
  const filled: string[] = [];
  const problems: string[] = [];
  const deck: Json = deckType ? { type: deckType } : {};
  const body: Json = {};
  /** A text the template has no place for: lost when it holds something. */
  const drop = (at: string, v: unknown) => {
    if (str(v)) lost.push(`${at}: “${str(v)}” (this template has no place for it)`);
  };

  switch (template) {
    case 'pick-one':
      body.cards = lines('questions', c.questions).map(({ x, at }) => {
        const q = isObj(x) ? x : {};
        drop(`${at}.overline`, q.overline);
        return { text: str(q.question), pick: words(q.options) };
      });
      break;
    case 'fill-the-blank': {
      body.cards = words(c.statements).map((text) => ({ text }));
      const answers = words(c.answers);
      deck.words = ['Always', 'Usually', 'Sometimes', 'Rarely', 'Never'];
      if (answers.length && !sameSet(answers, deck.words as string[]))
        lost.push(
          `answers: “${answers.join(' / ')}” (the app’s words are fixed: Always / Usually / Sometimes / Rarely / Never)`,
        );
      break;
    }
    case 'hold-the-heart': {
      deck.cards = words(c.statements).map((text) => ({ text }));
      const answers = words(c.answers);
      const fixed = ['No', 'Not really', 'Maybe', 'Yes', 'Absolutely'];
      if (answers.length && !sameSet(answers, fixed))
        lost.push(`answers: “${answers.join(' / ')}” (the app’s labels are fixed: ${fixed.join(' / ')})`);
      break;
    }
    case 'swipe-to-choose':
    case 'spin-the-bottle': {
      const qs = words(c.questions);
      body.cards = qs.map((text) => ({ text }));
      deck.answers =
        template === 'swipe-to-choose' ? ['{me}', '{p}', 'Both', 'Neither'] : ['Both', '{p}', 'Neither', '{me}'];
      // Owner, 2 Dec: cards that already say "Who's more likely to…" get no question line above them.
      if (qs.length && qs.every((q) => WHO_LINE.test(q))) deck.ask = '';
      else {
        deck.ask = 'Who’s more likely to…';
        filled.push('Question line: “Who’s more likely to…” (the cards don’t include it)');
      }
      break;
    }
    case 'never-have-i-ever': {
      const standard = skin === 'spicy' ? ['I have', 'I haven’t'] : ['Never', 'I have'];
      deck.statements = lines('cards', c.cards).map(({ x }) => {
        const card = isObj(x) ? x : {};
        const out: Json = { q: str(card.text) };
        const overline = str(card.overline);
        if (overline) out.overline = overline;
        const left = str(card.left_answer);
        const right = str(card.right_answer);
        // The app's own answers need no saving: left empty, the card shows them.
        if ((left || right) && !(same(left, standard[0]!) && same(right, standard[1]!))) {
          if (left) out.left = left;
          if (right) out.right = right;
        }
        return out;
      });
      break;
    }
    case 'open-answer':
    case 'partner-picks': {
      const list = lines('prompts', c.prompts).map(({ x }) => {
        const pr = isObj(x) ? x : {};
        const out: Json = { q: str(pr.question) };
        if (str(pr.helper)) out.helper = str(pr.helper);
        return out;
      });
      if (template === 'open-answer') deck.questions = list;
      else {
        deck.prompts = list;
        const ending = ENDINGS[str(c.ending).toLowerCase()];
        if (str(c.ending) && !ending)
          problems.push(`ending: “${str(c.ending)}” isn’t Pick a favourite, Pick the lie or Pick one rule.`);
        deck.ending = ending ?? 'favourite';
        if (!str(c.ending)) filled.push('Ending: Pick a favourite (the entry doesn’t say)');
      }
      break;
    }
    case 'pick-a-card': {
      const rounds = (Array.isArray(c.rounds) ? c.rounds : []).map((r) => ({
        cards: (Array.isArray(r) ? r : isObj(r) && Array.isArray(r.cards) ? r.cards : []).map((x) => {
          const card = isObj(x) ? x : {};
          return { tag: str(card.tag), text: str(card.question ?? card.text) };
        }),
      }));
      deck.perRound = rounds[0]?.cards.length ?? 3;
      deck.rounds = rounds;
      break;
    }
    case 'act-it-out':
      deck.prompts = words(c.words_to_act).map((answer) => ({ answer }));
      if (typeof c.seconds === 'number') deck.seconds = c.seconds;
      else {
        deck.seconds = 45;
        filled.push('Seconds per turn: 45 (the entry doesn’t say)');
      }
      break;
    case 'scratch-and-do':
      deck.dares = lines('dares', c.dares).map(({ x }) => {
        const d = isObj(x) ? x : {};
        return { tag: str(d.badge ?? d.tag), text: str(d.text) };
      });
      break;
    case 'spin-and-play':
      deck.slices = lines('slices', c.slices).map(({ x }) => {
        const sl = isObj(x) ? x : {};
        return { label: str(sl.name ?? sl.label), prompt: str(sl.prompt) };
      });
      break;
    case 'date-slots': {
      const known = ['move', 'where', 'for'];
      // The reels come as { move, where, for }, or (the v2 pack) as three plain lists in reel order,
      // or as three { label, words } (owner, 7 Dec data entry: plain lists were saved empty).
      let reels: Json = {};
      let ownLabels: string[] = [];
      if (isObj(c.reels)) reels = c.reels;
      else if (Array.isArray(c.reels)) {
        if (c.reels.length !== 3) problems.push(`reels: three reels (move, where, for), not ${c.reels.length}.`);
        c.reels.slice(0, 3).forEach((r, i) => {
          reels[known[i]!] = isObj(r) ? (r.words ?? r.options) : r;
          ownLabels[i] = isObj(r) ? str(r.label) : '';
        });
        if (!ownLabels.every(Boolean)) ownLabels = [];
      } else if (c.reels !== undefined) problems.push('reels: three lists of words, one per reel.');
      // Owner, 7 Dec: each reel can have its own label (WHO / WHAT / HOW LONG), in reel order.
      const labels = c.reel_labels !== undefined ? words(c.reel_labels) : ownLabels;
      if (c.reel_labels !== undefined && (labels.length !== 3 || labels.some((l) => !l)))
        problems.push('reel_labels: three labels, one per reel (move, where, for order)');
      labels.forEach((l, i) => {
        if (l.length > 9)
          problems.push(`reel_labels[${i}]: “${l}” is ${l.length} characters; at most 9 fit on the reel.`);
      });
      const own = labels.length === 3 && labels.every(Boolean);
      deck.reels = known.map((k, i) => ({ label: own ? labels[i]! : k.toUpperCase(), words: words(reels[k]) }));
      // An empty reel is never imported quietly.
      (deck.reels as { words: string[] }[]).forEach((r, i) => {
        if (!r.words.filter(Boolean).length) problems.push(`reels: the ${known[i]} reel (reel ${i + 1}) has no words.`);
      });
      for (const k of Object.keys(reels))
        if (!known.includes(k)) lost.push(`reels.${k} (Slots has three reels: move, where, for)`);
      // How the three picks join: {1} {2} {3}, or the app's {move} {where} {for}.
      // The content pack calls it result_line (owner, 7 Dec); sentence is the earlier name.
      const lineKey = str(c.result_line) ? 'result_line' : 'sentence';
      if (str(c[lineKey])) {
        const stored = sentenceToStored(str(c[lineKey]));
        const problem = sentenceProblem(stored);
        if (problem) problems.push(`${lineKey}: ${problem.replace(/^Result sentence: /, '')}`);
        else deck.template = stored;
      }
      break;
    }
    case 'beat-the-clock':
      if (typeof c.seconds === 'number') deck.seconds = c.seconds;
      deck.challenges = lines('challenges', c.challenges).map(({ x }) => {
        const ch = isObj(x) ? x : {};
        const out: Json = { text: str(ch.text) };
        if (str(ch.rule)) out.rule = str(ch.rule);
        if (typeof ch.target === 'number') out.target = ch.target;
        if (typeof ch.seconds === 'number') out.seconds = ch.seconds;
        return out;
      });
      break;
    case 'draw-it':
      deck.words = lines('words', c.words).map(({ x }) => {
        const w: Json = isObj(x) ? x : { word: x };
        return { word: str(w.word), decoys: words(w.decoys) };
      });
      break;
    case 'rock-paper-scissors':
      break;
  }
  for (const k of Object.keys(c)) {
    const v = c[k];
    const empty = v == null || v === '' || (Array.isArray(v) && !v.length) || (isObj(v) && !Object.keys(v).length);
    if (!(READS[template] ?? []).includes(k) && !empty) lost.push(`content.${k} (this template has no place for it)`);
  }
  if (Object.keys(deck).length) body.deck = deck;
  return { body, lost, filled, problems };
}

/* ---------- Who sees it ---------- */

const COUPLES = ['woman_man', 'two_women', 'two_men'];
/** The data-entry file's stages (owner, 6 Dec): new = 0 to 1 year, building = 1 to 5, long_term = 5+. */
const STAGE_OF: Record<string, CoupleStage> = { new: '0-1', building: '1-5', long_term: '5+' };

function audienceOf(
  show: Json,
  lost: string[],
  problems: string[],
): { audience: string | null; only: string | null; stages: CoupleStage[] } {
  const couples = strList(show.couple_types);
  let audience: string | null = null;
  if (couples.length && !COUPLES.every((x) => couples.includes(x))) {
    if (couples.length === 1 && couples[0] === 'two_women') audience = 'two-women';
    else if (couples.length === 1 && couples[0] === 'two_men') audience = 'two-men';
    else
      problems.push(
        `show_to.couple_types: “${couples.join(', ')}” (the panel takes all couples, two women or two men)`,
      );
  }
  const listed = strList(show.stages);
  const unknown = listed.filter((x) => !STAGE_OF[x]);
  if (unknown.length) problems.push(`show_to.stages: “${unknown.join(', ')}” (new, building or long_term)`);
  const stages = stagesValue(listed.map((x) => STAGE_OF[x]).filter((x): x is CoupleStage => !!x));
  if (show.living_together_only === true)
    lost.push('show_to.living_together_only (no such setting yet; it would show to every couple)');
  const ld = show.long_distance_only === true;
  const kids = show.parents_only === true;
  if (ld && kids)
    problems.push('show_to: long-distance only and parents only can’t both be on (one “shows only when” each)');
  return { audience, only: ld ? 'ld' : kids ? 'kids' : null, stages };
}

/* ---------- One entry ---------- */

const ITEM_KEYS = [
  'id',
  'type',
  'world',
  'category',
  'template',
  'variant',
  'skin',
  'title',
  'description',
  'image',
  'show_to',
  'interests',
  'works_apart',
  'content',
  'time',
  'how_it_works',
  'tabs',
  'categories',
];

/**
 * An entry's `categories` (owner, 7 Dec): every line "Tab › World › Category" it belongs under, as many
 * as the pack says; the first on a tab is its main one. A line must be on a tab the item is on, in its
 * own world or All worlds (on Do, Nights in is a Do game's own world).
 */
function categoryLinesOf(
  v: unknown,
  pillar: Tab,
  catalog: Json,
  body: Json,
  problems: string[],
  misplaced: { line: CategoryLine; problem: string }[] = [],
): CategoryLine[] {
  if (v === undefined || v === null) return [];
  const raw = Array.isArray(v) ? v.map(str).filter(Boolean) : [str(v)].filter(Boolean);
  const worlds = itemWorlds(pillar, catalog, body);
  const out: CategoryLine[] = [];
  for (const l of raw) {
    const parsed = parseLine(l);
    const refuse = (line: CategoryLine, problem: string) => {
      problems.push(problem);
      misplaced.push({ line, problem });
    };
    if (typeof parsed === 'string') problems.push(`categories: ${parsed}`);
    else if (!worlds[parsed.tab]) refuse(parsed, `categories: “${l}”: the item isn’t on ${TAB_NAME[parsed.tab]}.`);
    else if (parsed.scope !== ALL_SCOPE && !worlds[parsed.tab]!.includes(parsed.scope))
      refuse(
        parsed,
        worlds[parsed.tab]!.length
          ? `categories: “${l}” is a category of another world (the item is in ${worlds[parsed.tab]!.map((w) => scopeLabel(parsed.tab, w)).join(' and ')}).`
          : `categories: “${l}” is a category of another world (the item has no world on ${TAB_NAME[parsed.tab]}: only All worlds fits).`,
      );
    else if (!out.some((x) => sameLine(x, parsed))) out.push(parsed);
  }
  if (out.length > CATEGORY_LINKS_MAX)
    problems.push(`categories: ${out.length} lines; at most ${CATEGORY_LINKS_MAX} per item.`);
  return out;
}

/** The pack's `category_list`: tab, scope (world or All worlds), name and order each. */
function categoryListOf(v: unknown, blocking: string[]): (CategoryLine & { order: number })[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) {
    blocking.push('category_list: a list of { tab, scope, name, order }.');
    return [];
  }
  const out: (CategoryLine & { order: number })[] = [];
  v.forEach((c, i) => {
    const e = isObj(c) ? c : {};
    const name = str(e.name);
    const at = `category_list ${i + 1}`;
    const parsed = parseLine([str(e.tab), str(e.scope), name].join(' › '));
    if (typeof parsed === 'string') blocking.push(`${at}: ${parsed}`);
    else if (name.length > CATEGORY_NAME_MAX)
      blocking.push(`${at}: “${name}” is ${name.length} characters; at most ${CATEGORY_NAME_MAX}.`);
    else if (out.some((x) => sameLine(x, parsed))) blocking.push(`${at}: “${lineOf(parsed)}” is listed twice.`);
    else out.push({ ...parsed, order: typeof e.order === 'number' ? e.order : i + 1 });
  });
  // The order given, per tab and world.
  return out.sort((a, b) => a.order - b.order);
}

/** A game's tabs (owner, 6 Dec): "play", "do" or both; left out = both, as before. */
function gameTabs(v: unknown, problems: string[]): { play: boolean; do: boolean } {
  const list = strList(v).map((x) => x.toLowerCase());
  if (!list.length) return { play: true, do: true };
  const bad = list.filter((x) => x !== 'play' && x !== 'do');
  if (bad.length) problems.push(`tabs: “${bad.join(', ')}” (play, do or both)`);
  return { play: list.includes('play'), do: list.includes('do') };
}

export function convertEntry(raw: unknown, ctx: DataEntryContext = {}): DataEntryRow {
  const e = isObj(raw) ? raw : {};
  const sourceId = str(e.id);
  const title = str(e.title);
  const image = str(e.image) ? str(e.image).split('/').pop()! : null;
  const row: DataEntryRow = {
    sourceId,
    title,
    template: null,
    item: null,
    problems: [],
    lost: [],
    filled: [],
    image,
    categoryLines: [],
  };
  const { problems, lost, filled } = row;

  if (!/^[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+$/.test(sourceId)) problems.push(`id: “${sourceId}” isn’t like WAR-Q01.`);
  if (!title) problems.push('title: missing.');
  const skin = SKIN[str(e.skin).toLowerCase() || 'normal'];
  if (!skin) problems.push(`skin: “${str(e.skin)}” (normal or spicy).`);
  const picked = templateFor(e, skin ?? 'light', ctx.spec);
  if (typeof picked === 'string') {
    problems.push(picked);
    return row;
  }
  const { et, template } = picked;
  row.template = template;
  const recipe = recipeOf(template);
  if (!recipe) {
    problems.push(`${et.name}: the panel can’t create this template.`);
    return row;
  }
  const type = str(e.type).toLowerCase();
  const isGame = et.group === 'game';
  if (type && type !== (isGame ? 'game' : 'quiz'))
    problems.push(`type: “${type}”, but ${et.name} is a ${isGame ? 'game' : 'quiz'}.`);

  // Where it shows.
  const world = worldOf(str(e.world));
  const catLabel = str(e.category);
  const placement: PlacementChoice = { cats: [], worlds: [], extra: {}, warmUp: false };
  let catalogPlace: Json = {};
  const tabs = isGame && picksGameTabs(et) ? gameTabs(e.tabs, problems) : null;
  if (!isGame && strList(e.tabs).length) lost.push('tabs (only games choose Play and Do; a quiz sits on its own tab)');
  if (tabs && !tabs.play && !tabs.do) problems.push('tabs: a game needs Play, Do or both.');
  if (tabs && !tabs.play) {
    // Do only: Nights in › From our quiz answers, set by the template.
    if (str(e.world)) lost.push(`world: “${str(e.world)}” (a game on Do only sits in Nights in)`);
    if (catLabel) lost.push(`category: “${catLabel}” (games sit in a world, without categories)`);
    catalogPlace = placementCatalog(et, skin ?? 'light', placement);
  } else if (!world) problems.push(`world: “${str(e.world)}” isn’t one of the app’s worlds.`);
  else if (isGame) {
    if (tabs && !tabs.do) placement.noDo = true;
    // Games sit in Do › Nights in, and on Play in their world (Spicy world: the light game, owner 2 Dec,
    // or the Spicy look with skin “spicy”, owner 3 Dec).
    if (catLabel) lost.push(`category: “${catLabel}” (games sit in a world, without categories)`);
    // Connect again has no games. Warm-up has them on Play (the v2 pack; the server takes Play › Warm-up).
    if (world.id === 'clear-air') problems.push(`world: ${world.label} has no games.`);
    // A Spicy game (owner, 3 Dec) sits in the Spicy world only.
    else if (skin === 'spicy' && world.id !== SPICY_WORLD.id)
      problems.push(`world: a Spicy game sits in the Spicy world, not ${world.label}.`);
    else placement.extra.play = { world: world.id };
    catalogPlace = placementCatalog(et, skin!, placement);
  } else if (world.id === WARM_UP_WORLD.id) {
    // Warm-up is a world of its own on Quiz (owner, 30 Nov): no categories.
    if (catLabel) lost.push(`category: “${catLabel}” (Warm-up has no categories)`);
    catalogPlace = { category: WARM_UP_WORLD.id, alsoPillars: [] };
  } else {
    if ((world.id === SPICY_WORLD.id) !== (skin === 'spicy'))
      problems.push(
        skin === 'spicy'
          ? `world: a Spicy quiz sits in the Spicy world, not ${world.label}.`
          : 'world: a quiz in the Spicy world needs skin “spicy”.',
      );
    // v2 pack (owner, 7 Dec): the quiz sits in its `world`; its rows are the Explore `categories` lines.
    // An older file's `category` (the world's sub row) is still read when it names one.
    const cat = catLabel ? catOf(world, catLabel) : null;
    if (cat) placement.cats = [cat.key];
    else {
      if (catLabel) lost.push(`category: “${catLabel}” (not a row of ${world.label}; use categories)`);
      placement.worlds = [world.id];
    }
    catalogPlace = placementCatalog(et, skin!, placement);
  }

  const show = isObj(e.show_to) ? e.show_to : {};
  const who = audienceOf(show, lost, problems);
  const only = onlyFor(skin!, placement, et, who.only === 'ld' ? 'ld' : who.only === 'kids' ? 'kids' : 'everyone');

  const interests = strList(e.interests);
  if (ctx.interests) {
    const known = interestValues(ctx.interests);
    const bad = interests.filter((x) => !known.includes(x));
    if (bad.length) problems.push(`interests: “${bad.join(', ')}” aren’t the app’s interests or groups.`);
  }
  if (interests.length > 12) problems.push('interests: at most 12.');

  const built = buildBody(template, recipe.deckType, isObj(e.content) ? e.content : {}, skin!);
  problems.push(...built.problems);
  lost.push(...built.lost);
  filled.push(...built.filled);
  const description = str(e.description);
  if (description) built.body.intro = description;
  else if (!isGame) problems.push('description: missing (every quiz needs one).');

  const t = templateOf(ctx.spec, template);
  const time = str(e.time);
  const start = timing(et);
  const count = t ? itemCount(t, { body: built.body }) : null;
  if (!time)
    filled.push(
      `Time it takes: not in the entry (the meta line shows the count only; minutes ${start.minutes}, time “${durationOfMinutes(start.minutes)}”)`,
    );
  const how = strList(e.how_it_works);
  if (how.length > 3) lost.push(`how_it_works: lines after the third (“${how.slice(3).join('”, “')}”)`);

  // Explore lists an item only with meta, duration and vibes (listing.ts): never left out.
  const catalog: Json = withListingFields({
    title,
    meta: metaLine(count, time),
    where: defaultWhere(et),
    minutes: (time && minutesOf(time)) || start.minutes,
    ...(time ? { duration: time } : {}),
    vibes: [],
    price: null,
    ...filterFields(et, t?.modes ?? (isGame ? ['together', 'bothPhones'] : ['together', 'later', 'solo'])),
    ...catalogPlace,
    ...recipeCatalog(recipe, skin === 'spicy'),
    // A Spicy game stays on Do › Nights in, with the Spicy world on Play (as the entry flow stores it).
    ...(skin === 'spicy' && !isGame ? { category: 'spicy' } : {}),
    ...(only ? { only } : {}),
    ...(who.audience ? { audience: who.audience } : {}),
    ...(who.stages.length ? { stages: who.stages } : {}),
    ...(interests.length ? { interests } : {}),
    ...(how.length ? { howItWorks: how.slice(0, 3) } : {}),
  });
  if (Array.isArray(catalog.alsoPillars) && !catalog.alsoPillars.length) delete catalog.alsoPillars;
  if (storedHome(et) !== recipe.pillar)
    problems.push(`${et.name}: saved on ${recipe.pillar}, guide home ${storedHome(et)}.`);
  const pillar = homeFor(et, placement);
  const misplaced: { line: CategoryLine; problem: string }[] = [];
  row.categoryLines = categoryLinesOf(e.categories, pillar, catalog, built.body, problems, misplaced);
  if (misplaced.length) row.misplacedLines = misplaced;

  for (const k of Object.keys(e))
    if (!ITEM_KEYS.includes(k) && e[k] != null && e[k] !== '')
      lost.push(`${k} (not a data-entry field the panel knows)`);

  if (!problems.length)
    row.item = {
      id: sourceId.toLowerCase(),
      code: sourceId,
      pillar,
      kind: kindFor(et, placement, recipe.kind),
      catalog,
      body: built.body,
    };
  return row;
}

/* ---------- The whole file ---------- */

export function convertDataEntry(file: { items: unknown[] } & Json, ctx: DataEntryContext = {}): DataEntryParse {
  const fileNotes: string[] = [];
  if (file.version !== undefined && file.version !== 'v1' && file.version !== 'v2')
    fileNotes.push(`File version “${String(file.version)}”: the panel reads v1 and v2. Check the preview closely.`);
  const how = Array.isArray(file.how_it_works) ? file.how_it_works.length : 0;
  if (how)
    fileNotes.push(
      `how_it_works: ${how} steps per template and play mode are not imported. How it works is per item (owner, 2 Dec): give an entry its own “how_it_works” (up to 3 lines), or leave it out and the app shows the template’s steps.`,
    );
  const blocking: string[] = [];
  const categoryList = categoryListOf(file.category_list, blocking);
  const rows = file.items.map((i) => convertEntry(i, ctx));
  // Every line names a category of the list or one already on Categories: an unknown one is never created.
  const uses = categoryList.length > 0 || rows.some((r) => r.categoryLines.length > 0 || r.misplacedLines?.length);
  if (uses && !ctx.categories)
    blocking.push('This server doesn’t have Explore categories yet: the file’s categories can’t be imported.');
  else if (uses) {
    const unknown = new Set<string>();
    for (const r of rows)
      for (const l of r.categoryLines)
        if (!findCategory(ctx.categories!, l) && !categoryList.some((x) => sameLine(x, l))) {
          r.problems.push(`categories: “${lineOf(l)}” isn’t in category_list or on Categories.`);
          unknown.add(lineOf(l));
        }
    // A line refused for its tab or world that also names no category: say it's unknown (the real problem).
    for (const r of rows)
      for (const m of r.misplacedLines ?? [])
        if (!findCategory(ctx.categories!, m.line) && !categoryList.some((x) => sameLine(x, m.line))) {
          const at = r.problems.indexOf(m.problem);
          const msg = `categories: “${lineOf(m.line)}” isn’t in category_list or on Categories.`;
          if (at >= 0) r.problems[at] = msg;
          else r.problems.push(msg);
          unknown.add(lineOf(m.line));
        }
    if (unknown.size) blocking.push(`Lines that match no category (never created): ${[...unknown].join('; ')}.`);
  }
  const seen = new Set<string>();
  for (const r of rows) {
    if (r.sourceId && seen.has(r.sourceId)) {
      r.problems.push(`${r.sourceId} is listed twice in this file.`);
      r.item = null;
    }
    seen.add(r.sourceId);
  }
  return { rows, fileNotes, categoryList, blocking };
}
