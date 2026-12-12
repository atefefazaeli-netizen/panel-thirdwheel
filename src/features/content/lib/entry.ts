// The content entry flow (owner, 27 Nov, "Content entry flow" v2): skin first, then the template,
// where it shows, who sees it, ranking, the content and a review as the app shows it. Pure: this file
// turns the person's choices into the catalog fields the API stores, so nobody types a technical
// value. World and category keys are the app's own (app src/features/explore/catalog.ts `TILES`,
// labels from sections.ts `SECTION_LABEL`); the person sees the labels, the snapshot keeps the keys.

import { GUIDE_TEMPLATES, type GuideTemplate } from './guide';
import { templateOf, type ContentLimitsSpec } from './limits';
import { onlyList, type OnlyValue } from '../api/types';

export type Tab = 'quiz' | 'play' | 'do';
export type Skin = 'light' | 'spicy';
export const TABS: readonly Tab[] = ['quiz', 'play', 'do'];
export const TAB_LABEL: Record<Tab, string> = { quiz: 'Quiz', play: 'Play', do: 'Do' };

type Json = Record<string, unknown>;

export interface Category {
  /** The stored key (`catalog.sub`). */
  key: string;
  /** What the app shows. */
  label: string;
}
export interface World {
  id: string;
  label: string;
  /** Empty: the world has no categories inside (Play worlds, Thoughtful surprises, Family days). */
  cats: Category[];
}

const c = (key: string, label = key): Category => ({ key, label });

/** Quiz worlds and their categories, in the app's order (Clear the air is hidden in Release 1). */
export const QUIZ_WORLDS: readonly World[] = [
  {
    id: 'laughs',
    label: 'Laughs',
    cats: [
      c('Guess My Answer'),
      c('Would You Rather'),
      c('Hot Takes'),
      c('Never Have I Ever'),
      c('Story with a Twist'),
    ],
  },
  {
    id: 'know-me',
    label: 'Know Me',
    cats: [
      c('The Basics', 'A little about me'),
      c('Before Us', 'Life before we met'),
      c('Ways I Feel Loved', 'How I feel loved'),
      c('36 Questions'),
      c('Growing Up'),
      c('Inner World'),
      c('Moods & Stress', 'Moods & stress'),
      c('Personality Play', 'My personality'),
    ],
  },
  {
    id: 'us',
    label: 'Us two',
    cats: [
      c('Our Story'),
      c('Check-in'),
      c('Appreciation', 'What I love about you'),
      c('Rules of Us', 'Our ground rules'),
      c('Everyday Us', 'Everyday us'),
      c('Picking Your Battles'),
    ],
  },
  {
    id: 'real-life',
    label: 'Real Life',
    cats: [
      c('Money Talks', 'Money matters'),
      c('Home & Chores', 'Sharing chores'),
      c('In-laws & Family'),
      c('Work & Ambition', 'Work & ambitions'),
      c('Health & Body', 'Health & body'),
      c('Time & Space', 'Together & apart'),
      c('Phones & Socials', 'Phones & social media'),
      c('Friends & Social Life'),
    ],
  },
  {
    id: 'future',
    label: 'Future',
    cats: [
      c('Bucket List'),
      c('Kids & Family Plans'),
      c('Next Steps'),
      c('Future Us', 'Our future'),
      c('My Dreams, Your Dreams', 'Our individual dreams'),
      c('Values', 'Values & choices'),
      c('Faith & Meaning', 'Beliefs & meaning'),
      c('Culture & Roots', 'Culture & roots'),
      c('Someday Talks', 'Someday Talks (opt-in)'),
      c('World & Us'),
      c('Legacy', 'Our legacy'),
    ],
  },
  // Owner, 30 Nov: "Connect again" replaces "Clear the air" (the id stays `clear-air`); no categories.
  { id: 'clear-air', label: 'Connect again', cats: [] },
];

/** The Spicy world: the only world a Spicy item lives in. */
export const SPICY_WORLD: World = {
  id: 'spicy',
  label: 'Spicy',
  cats: [
    c('Our ground rules', 'Intimacy boundaries'),
    c('Peak Moments', 'Favorite moments'),
    c('Strangers Again', 'Rediscovering us'),
    c('Grey Area'),
    c('Off Limits'),
    c('Just Imagine'),
    c('Slow Burn'),
    c('In Their Element', 'What draws me to you'),
    c('Say It To Me'),
    c('You or Me'),
    c('Never Have I Ever'),
  ],
};

/** Play worlds: the quiz worlds' tiles, with no categories inside (Connect again has no games). */
export const PLAY_WORLDS: readonly World[] = QUIZ_WORLDS.filter((w) => w.id !== 'clear-air').map((w) => ({
  id: w.id,
  label: w.label,
  cats: [],
}));

/**
 * Owner, 30 Nov: Warm-up, first on Quiz and Play, only for couples together 0 to 1 year (owner, 7 Dec; was under 6 months). An item
 * joins it through `catalog.alsoIn` and stays in its own world too (the "Also in Warm-up" switch).
 */
export const WARM_UP_WORLD: World = { id: 'warm-up', label: 'Warm-up', cats: [] };

/** Do worlds an Outdoor item can sit in (Nights in is for games and Cook together; Spicy is never Out). */
export const OUT_WORLDS: readonly World[] = [
  {
    id: 'eat-drink',
    label: 'Eat & drink',
    cats: ['Restaurants', 'Brunch', 'Bars', 'Cafés', 'Tastings', 'Food trucks'].map((k) => c(k)),
  },
  {
    id: 'events',
    label: 'Events',
    cats: ['Concerts', 'Comedy', 'Theater', 'Cinema', 'Festivals', 'Markets', 'Exhibitions', 'Sports'].map((k) => c(k)),
  },
  {
    id: 'outdoors',
    label: 'Outdoors',
    cats: ['Walks', 'Hikes', 'Picnics', 'Beach', 'Parks & gardens', 'Stargazing', 'On the water'].map((k) => c(k)),
  },
  { id: 'move', label: 'Move', cats: ['Racket sports', 'Climbing', 'Dance', 'Bike', 'Run', 'Yoga'].map((k) => c(k)) },
  {
    id: 'make',
    label: 'Make',
    cats: ['Pottery', 'Cooking class', 'Paint & sip', 'Workshops', 'Kits'].map((k) => c(k)),
  },
  {
    id: 'relax',
    label: 'Relax',
    cats: [c('Spa'), c('Massage'), c('Sauna'), c('Hot springs'), c('Slow day', 'Take it easy')],
  },
  {
    id: 'getaways',
    label: 'Getaways',
    cats: ['Day trips', 'One night away', 'Cabins', 'City breaks', 'Road trips'].map((k) => c(k)),
  },
  { id: 'send', label: 'Thoughtful surprises', cats: [] },
  { id: 'family', label: 'Family days', cats: [] },
];

/** Where a Do game or Cook together sits on the Do tab: set by the template, never chosen. */
export const NIGHTS_IN_GAMES = {
  world: 'nights-in',
  worldLabel: 'Nights in',
  cat: c('From your quizzes', 'From our quiz answers'),
};
export const NIGHTS_IN_COOK = { world: 'nights-in', worldLabel: 'Nights in', cat: c('Cook together') };

/** How an entry template is placed on its home tab. */
export type Placement = 'worlds' | 'nights-in-games' | 'cook' | 'outdoor';

export interface EntryTemplate extends GuideTemplate {
  /** The guide's home tab. */
  home: Tab;
  /** The tab the item is saved with today (`pillar`), when it differs from the guide's home tab. */
  savedHome?: Tab;
  /** Extra tabs the template can play on (`catalog.alsoPillars`). */
  also: Tab[];
  placement: Placement;
  /** The template produces a winner: the league checkbox goes on these once the server stores it (docs/CONTENT_ENTRY_SERVER_NEEDS.md). */
  winner: boolean;
}

const META: Record<number, Pick<EntryTemplate, 'home' | 'also' | 'placement' | 'winner' | 'savedHome'>> = {
  1: { home: 'quiz', also: [], placement: 'worlds', winner: false },
  2: { home: 'quiz', also: [], placement: 'worlds', winner: false },
  3: { home: 'quiz', also: [], placement: 'worlds', winner: false },
  4: { home: 'quiz', also: ['play'], placement: 'worlds', winner: false },
  5: { home: 'quiz', also: [], placement: 'worlds', winner: false },
  6: { home: 'quiz', also: [], placement: 'worlds', winner: false },
  // Card deck, Draw & guess and Rock paper scissors: Play in the guide. New items are saved on Do
  // (the shape the app was tested with on 26 Nov) and listed on Play as an extra tab, until the app
  // is checked with Play as their home.
  7: { home: 'play', savedHome: 'do', also: ['do'], placement: 'nights-in-games', winner: false },
  8: { home: 'do', also: ['play'], placement: 'nights-in-games', winner: false },
  9: { home: 'do', also: ['play'], placement: 'nights-in-games', winner: false },
  10: { home: 'do', also: ['play'], placement: 'nights-in-games', winner: false },
  11: { home: 'do', also: ['play'], placement: 'nights-in-games', winner: false },
  12: { home: 'play', savedHome: 'do', also: ['do'], placement: 'nights-in-games', winner: true },
  13: { home: 'play', savedHome: 'do', also: ['do'], placement: 'nights-in-games', winner: true },
  14: { home: 'play', also: [], placement: 'worlds', winner: true },
  15: { home: 'do', also: [], placement: 'cook', winner: false },
  16: { home: 'do', also: [], placement: 'outdoor', winner: false },
};

export const ENTRY_TEMPLATES: readonly EntryTemplate[] = GUIDE_TEMPLATES.map((g) => ({ ...g, ...META[g.n]! }));

/** The tab an item of this template is stored on (`pillar`) when Do is ticked. */
export const storedHome = (t: EntryTemplate): Tab => t.savedHome ?? t.home;
/** Games (owner, 6 Dec): Play and Do are ticked separately, at least one. */
export const picksGameTabs = (t: EntryTemplate) => t.placement === 'nights-in-games';
/** The tabs it shows on besides its stored home: the guide's also-tabs, plus the guide's home when stored elsewhere. */
export const extraTabs = (t: EntryTemplate): Tab[] => {
  const home = storedHome(t);
  return TABS.filter((k) => k !== home && (k === t.home || t.also.includes(k)));
};

/**
 * Every way a guide template plays on this skin (Open answer: Side by side, Partner picks), first is the
 * default. With the spec, a Spicy way shows only when the server's template has the Spicy skin: the
 * Spicy games (owner, 3 Dec) appear once the server's limits allow them (2026-12-03.1), not before.
 */
export function variantsFor(
  t: GuideTemplate,
  skin: Skin,
  spec?: ContentLimitsSpec,
): { template: string; label: string; variant?: string }[] {
  const all = guideVariants(t, skin);
  if (!spec || skin !== 'spicy') return all;
  return all.filter((v) => templateOf(spec, v.template)?.skins.includes('spicy') ?? false);
}

function guideVariants(t: GuideTemplate, skin: Skin): { template: string; label: string; variant?: string }[] {
  if (!t.variants.length) return [];
  const pick = (v: GuideTemplate['variants'][number]) => ({
    template: v.template,
    label: v.label,
    ...(v.variant ? { variant: v.variant } : {}),
  });
  const own = t.variants.filter((v) => v.skin === skin);
  if (own.length) return own.map(pick);
  // You or Me: one template per skin, named in the label.
  if (t.n === 4) {
    const v = t.variants[skin === 'light' ? 0 : 1];
    return v ? [pick(v)] : [];
  }
  // Templates without a skin choice are Light only.
  return skin === 'light' && !t.variants.some((v) => v.skin) ? t.variants.map(pick) : [];
}

/** The API template key a guide template opens for a skin, or null when it has no such skin. */
export function variantFor(
  t: GuideTemplate,
  skin: Skin,
  spec?: ContentLimitsSpec,
): { template: string; label: string } | null {
  return variantsFor(t, skin, spec)[0] ?? null;
}

/** Templates listed under a tab for a skin: the ones whose guide home or extra tabs include it. */
export function templatesFor(tab: Tab, skin: Skin, spec?: ContentLimitsSpec): EntryTemplate[] {
  return ENTRY_TEMPLATES.filter(
    (t) =>
      (t.home === tab || t.also.includes(tab)) &&
      (variantFor(t, skin, spec) || (!t.variants.length && skin === 'light')),
  );
}

export const entryTemplateOf = (apiTemplate: string | undefined | null): EntryTemplate | null =>
  (apiTemplate && ENTRY_TEMPLATES.find((t) => t.variants.some((v) => v.template === apiTemplate))) || null;

/* ---------- Where it shows ---------- */

/** What the person ticked, per tab. Home-tab worlds and categories can be many; an extra tab holds one world and at most one category. */
export interface PlacementChoice {
  /** Home tab: ticked category keys (Quiz, Outdoor), in tick order. */
  cats: string[];
  /** Home tab: ticked worlds without categories (Play worlds, Thoughtful surprises, Family days). */
  worlds: string[];
  /** Extra tabs switched on, with their one world (and category). */
  extra: Partial<Record<Tab, { world: string; cat?: string } | null>>;
  /** "Also in Warm-up" (Quiz and Play items): `catalog.alsoIn` gets 'warm-up'. */
  warmUp?: boolean;
  /** A game with Do switched off (owner, 6 Dec): it is stored on Play, in its Play world. */
  noDo?: boolean;
}

export const emptyPlacement = (): PlacementChoice => ({ cats: [], worlds: [], extra: {}, warmUp: false });

/** A game on Play only: Do switched off. */
const playOnly = (t: EntryTemplate, p: PlacementChoice) => picksGameTabs(t) && !!p.noDo;

/** The tab the item is stored on (`pillar`): the template's, or Play for a game with Do off. */
export const homeFor = (t: EntryTemplate, p: PlacementChoice): Tab => (playOnly(t, p) ? 'play' : storedHome(t));

/** The kind a new item is created with: a game stored on Play is a Play kind, like the Play games. */
export const kindFor = (t: EntryTemplate, p: PlacementChoice, recipeKind: string): string =>
  playOnly(t, p) ? 'type-play' : recipeKind;

/** Items stored on Quiz or Play can also be in Warm-up. */
export const canWarmUp = (t: EntryTemplate) => storedHome(t) === 'quiz' || storedHome(t) === 'play';

/** The worlds a home tab offers for this template and skin. */
export function homeWorlds(t: EntryTemplate, skin: Skin): readonly World[] {
  if (skin === 'spicy') return [SPICY_WORLD];
  const home = storedHome(t);
  if (t.placement === 'outdoor') return OUT_WORLDS;
  if (home === 'quiz') return QUIZ_WORLDS;
  if (home === 'play') return PLAY_WORLDS;
  return [];
}

/**
 * A game with no Spicy version can sit in the Spicy world on Play (owner, 2 Dec): it plays its
 * light board there (`catalog.skin: 'light'`), shown only to adults with Spicy on.
 */
export const lightInSpicy = (t: EntryTemplate | undefined, skin: Skin) => skin === 'light' && t?.group === 'game';

/**
 * A Spicy game (owner, 3 Dec: Pick a Card, Act It Out and Slots have a Spicy look, app f87def33) sits
 * in the Spicy world on Play, besides Do › Nights in. Stored like a Spicy quiz: `only: 'spicy'`.
 */
export const spicyGame = (t: EntryTemplate | undefined, skin: Skin) => skin === 'spicy' && t?.group === 'game';

/** The worlds an extra tab offers. Do extra tabs are fixed (Nights in › From our quiz answers). */
export function extraWorlds(tab: Tab, skin: Skin, t?: EntryTemplate): readonly World[] {
  if (tab === 'do') return [];
  if (skin === 'spicy') return [{ ...SPICY_WORLD, cats: tab === 'play' ? [] : SPICY_WORLD.cats }];
  if (tab === 'play' && lightInSpicy(t, skin)) return [...PLAY_WORLDS, { ...SPICY_WORLD, cats: [] }];
  return tab === 'play' ? PLAY_WORLDS : QUIZ_WORLDS;
}

/** The light game was placed in the Spicy world on Play. */
const inSpicyWorld = (t: EntryTemplate, skin: Skin, p: PlacementChoice) =>
  lightInSpicy(t, skin) && p.extra.play?.world === SPICY_WORLD.id;

const worldOfCat = (worlds: readonly World[], key: string) => worlds.find((w) => w.cats.some((x) => x.key === key));

/** The catalog fields for where the item shows. */
export function placementCatalog(t: EntryTemplate, skin: Skin, p: PlacementChoice): Json {
  const out: Json = {};
  if (playOnly(t, p)) {
    // Stored on Play, in its world there (the Spicy world for a Spicy game or a light game placed there).
    const w = p.extra.play?.world;
    if (w) out.category = skin === 'spicy' ? 'spicy' : w;
    out.alsoPillars = [];
    if (inSpicyWorld(t, skin, p)) out.skin = 'light';
    return out;
  }
  if (t.placement === 'nights-in-games' && storedHome(t) === 'do') {
    out.category = NIGHTS_IN_GAMES.world;
    out.sub = NIGHTS_IN_GAMES.cat.key;
  } else if (t.placement === 'cook') {
    out.category = NIGHTS_IN_COOK.world;
    out.sub = NIGHTS_IN_COOK.cat.key;
  } else {
    const worlds = homeWorlds(t, skin);
    const fromCats = p.cats.map((k) => worldOfCat(worlds, k)?.id).filter((x): x is string => !!x);
    const ticked = [...new Set([...fromCats, ...p.worlds.filter((w) => worlds.some((x) => x.id === w))])];
    const cats = p.cats.filter((k) => !!worldOfCat(worlds, k));
    if (ticked.length) out.category = ticked[0];
    if (ticked.length > 1) out.alsoIn = ticked.slice(1);
    if (cats.length) out.sub = cats[0];
    if (cats.length > 1) out.alsoSubs = cats.slice(1);
  }
  if (p.warmUp && canWarmUp(t)) out.alsoIn = [...((out.alsoIn as string[]) ?? []), WARM_UP_WORLD.id];
  const also: Json[] = [];
  for (const tab of extraTabs(t)) {
    const e = p.extra[tab];
    if (!e) continue;
    if (tab === 'do') also.push({ pillar: 'do', category: NIGHTS_IN_GAMES.world, sub: NIGHTS_IN_GAMES.cat.key });
    else if (e.world)
      also.push({ pillar: tab, category: skin === 'spicy' ? 'spicy' : e.world, ...(e.cat ? { sub: e.cat } : {}) });
  }
  out.alsoPillars = also;
  if (inSpicyWorld(t, skin, p)) out.skin = 'light';
  return out;
}

/** What still needs a choice before the item can be saved, in words. */
export function placementProblems(t: EntryTemplate, skin: Skin, p: PlacementChoice): string[] {
  const out: string[] = [];
  const cat = placementCatalog(t, skin, p);
  if (playOnly(t, p) && !p.extra.play) {
    out.push('Where it shows: switch on Play, Do or both.');
    return out;
  }
  if (!cat.category && !playOnly(t, p))
    out.push(
      `Where it shows: tick at least one ${homeWorlds(t, skin).some((w) => w.cats.length) ? 'world or category' : 'world'} on ${TAB_LABEL[storedHome(t)]}.`,
    );
  if (spicyGame(t, skin) && p.extra.play && p.extra.play.world !== SPICY_WORLD.id)
    out.push('Where it shows: on Play, a Spicy game sits in the Spicy world.');
  for (const tab of extraTabs(t)) {
    const e = p.extra[tab];
    if (e && tab !== 'do' && !e.world)
      out.push(`Where it shows: pick a world on ${TAB_LABEL[tab]}, or switch ${TAB_LABEL[tab]} off.`);
  }
  return out;
}

/** The categories and worlds ticked, as the app labels them (for the review line). */
export function placementLines(t: EntryTemplate, skin: Skin, p: PlacementChoice): string[] {
  const cat = placementCatalog(t, skin, p);
  const lines: string[] = [];
  const label = (worlds: readonly World[], id: unknown) => worlds.find((w) => w.id === id)?.label ?? String(id ?? '');
  const catLabel = (key: string) =>
    [...QUIZ_WORLDS, SPICY_WORLD, ...OUT_WORLDS].flatMap((w) => w.cats).find((x) => x.key === key)?.label ??
    (key === NIGHTS_IN_GAMES.cat.key ? NIGHTS_IN_GAMES.cat.label : key);
  const home = homeFor(t, p);
  if (playOnly(t, p)) {
    if (cat.category) lines.push(`Play › ${label([...extraWorlds('play', skin, t), SPICY_WORLD], cat.category)}`);
    return lines;
  }
  if (cat.category) {
    const worlds =
      cat.category === 'nights-in' ? [{ id: 'nights-in', label: 'Nights in', cats: [] }] : homeWorlds(t, skin);
    const ws = [cat.category, ...((cat.alsoIn as string[]) ?? [])]
      .map((w) => label([...worlds, WARM_UP_WORLD], w))
      .join(', ');
    const cs = [cat.sub, ...((cat.alsoSubs as string[]) ?? [])].filter((x): x is string => !!x).map(catLabel);
    lines.push(`${TAB_LABEL[home]} › ${ws}${cs.length ? ` › ${cs.join(', ')}` : ''}`);
  }
  for (const a of (cat.alsoPillars as { pillar: Tab; category: string; sub?: string }[]) ?? []) {
    const worlds =
      a.pillar === 'do'
        ? [{ id: 'nights-in', label: 'Nights in', cats: [] }]
        : [...extraWorlds(a.pillar, skin), SPICY_WORLD];
    lines.push(`${TAB_LABEL[a.pillar]} › ${label(worlds, a.category)}${a.sub ? ` › ${catLabel(a.sub)}` : ''}`);
  }
  return lines;
}

/* ---------- Where pill ---------- */

export type WhereValue = 'anywhere' | 'home' | 'out' | 'outside' | 'apart';
export const WHERE_WORDS: Record<WhereValue, string> = {
  anywhere: 'Anywhere',
  home: 'At home',
  out: 'Out',
  outside: 'Out',
  apart: 'Apart',
};

/**
 * The places this template can be played, as the app's Where pill names them (Anywhere, At home,
 * Out, Apart: app sheets.tsx `WHERE_OPTIONS`; it has no separate Outside). Anywhere is always on,
 * and Outdoor is always Out.
 */
export const whereOptions = (t: EntryTemplate): WhereValue[] =>
  t.placement === 'outdoor' ? ['anywhere', 'out'] : ['anywhere', 'home', 'apart'];
/** Ticks that can't be changed for this template. */
export const lockedWhere = (t: EntryTemplate): WhereValue[] =>
  t.placement === 'outdoor' ? ['anywhere', 'out'] : ['anywhere'];

export function defaultWhere(t: EntryTemplate): WhereValue[] {
  // Out covers venues (`out`) and free places (`outside`, which the app shows under Out too).
  if (t.placement === 'outdoor') return ['anywhere', 'out', 'outside'];
  if (t.placement === 'nights-in-games') return ['anywhere', 'home'];
  return ['anywhere', 'home', 'apart'];
}

/* ---------- Who sees it ---------- */

export type Who = 'everyone' | 'kids' | 'ld';
export const WHO_LABEL: Record<Who, string> = {
  everyone: 'Everyone',
  kids: 'Families with kids only',
  ld: 'Long-distance couples only',
};

/** "Seen by …" in the review step, one line per `catalog.only` value (all must apply). */
export const ONLY_SEEN_BY: Record<OnlyValue, string> = {
  spicy: 'adults with Spicy on',
  kids: 'families with kids only',
  ld: 'long-distance couples only',
  'opt-in': 'couples who turned on Someday Talks',
};

/** When the skin or a ticked category already decides who sees it: the stored value and why. */
export function forcedWho(skin: Skin, p: PlacementChoice, t: EntryTemplate): { only: string; why: string } | null {
  if (skin === 'spicy')
    return { only: 'spicy', why: 'Adults with Spicy on. Never in Family mode, Out or notifications.' };
  if (inSpicyWorld(t, skin, p))
    return {
      only: 'spicy',
      why: 'Adults with Spicy on: the game sits in the Spicy world (it plays its light version).',
    };
  if (t.placement === 'outdoor' && p.worlds.includes('send'))
    return { only: 'ld', why: 'Long-distance couples only: Thoughtful surprises is their world.' };
  if (t.placement === 'outdoor' && p.worlds.includes('family'))
    return { only: 'kids', why: 'Families with kids only: Family days is their world.' };
  if (p.cats.includes('Someday Talks')) return { only: 'opt-in', why: 'Couples who turned on Someday Talks.' };
  return null;
}

/** A Spicy item can still be for long-distance couples or families only: every value must apply (QC 24 panel A2). */
export const whoBesideForced = (skin: Skin, p: PlacementChoice, t: EntryTemplate) =>
  forcedWho(skin, p, t)?.only === 'spicy';

/** The stored `catalog.only` values: what the skin or category decides, and the Who choice when it can go beside it. */
export const onlyFor = (skin: Skin, p: PlacementChoice, t: EntryTemplate, who: Who | readonly Who[]): OnlyValue[] => {
  const forced = forcedWho(skin, p, t)?.only as OnlyValue | undefined;
  const chosen = onlyList(typeof who === 'string' ? [who] : who);
  if (!forced) return chosen;
  return onlyList(whoBesideForced(skin, p, t) ? [forced, ...chosen] : [forced]);
};

/* ---------- Audience (owner, 30 Nov) ---------- */

/** Who can see an item (`catalog.audience`): every couple, two women only, or two men only. */
export type Audience = 'all' | 'two-women' | 'two-men';
export const AUDIENCE_LABEL: Record<Audience, string> = {
  all: 'All couples',
  'two-women': 'Two women',
  'two-men': 'Two men',
};
/** The stored value: no audience for all couples. */
export const audienceValue = (a: Audience): 'two-women' | 'two-men' | null => (a === 'all' ? null : a);

/* ---------- What Explore's filters read (app filters.ts) ---------- */

/**
 * Catalog fields the app's Explore filters read, set from the template: Quiz › "Together on my
 * phone" matches `play: 'one-phone'`; Play › "Play offline" leaves out games with
 * `need: 'two-phones'` (phone games, as the catalog's own games carry).
 */
export function filterFields(t: EntryTemplate, modes: readonly string[]): Json {
  if (t.group === 'quiz') return { play: modes.includes('together') ? 'one-phone' : 'two-phones' };
  if (t.group === 'game') return { need: 'two-phones' };
  return {};
}

/** Do › Out › Time, the app's bands (filters.ts `doTime`), with the minutes the panel saves for each. */
export const OUT_TIMES = [
  { key: 'u60', label: 'Under 1 hr', minutes: 45 },
  { key: '60-120', label: '1–2 hrs', minutes: 90 },
  { key: 'half', label: 'Half day', minutes: 240 },
  { key: 'full', label: 'Full day', minutes: 480 },
  { key: 'overnight', label: 'Overnight', minutes: 1440 },
] as const;

/* ---------- Ranking (one value each today: ADMIN_API.md › Content › Validation) ---------- */

export const OCCASION_WORDS = {
  anniversary: 'Anniversary',
  birthday: 'Birthday',
  celebration: 'Celebration',
  gift: 'Gift',
} as const;
export const TIME_WORDS = { evening: 'Evening', weekend: 'Weekend', late: 'Late night' } as const;

/* ---------- Time and the card's meta line, from the template ---------- */

/** A recipe's time as the server labels its dishes: "40 min", "1 hr", "1 hr 15 min". */
export function cookDuration(m: number): string {
  return m >= 60 ? `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`;
}

/** Cook together: the time, duration and meta line for a recipe of `m` minutes. */
export function cookTiming(m: number): { minutes: number; duration: string; meta: string } {
  const duration = cookDuration(m);
  return { minutes: m, duration, meta: `${duration} · At home` };
}

export function timing(t: EntryTemplate): { minutes: number; duration: string; meta: string } {
  if (t.placement === 'outdoor') return { minutes: 45, duration: 'Under 1 hr', meta: 'Under 1 hr · Outside' };
  // Owner, 1 Dec: every recipe has its own time, so the entry starts empty (0) and asks for it.
  if (t.placement === 'cook') return { minutes: 0, duration: '', meta: 'At home' };
  // Owner, 2 Dec: quizzes and games ask for their own time; the meta line is the count and that time.
  if (t.group === 'quiz') return { minutes: 5, duration: '', meta: '' };
  return { minutes: 20, duration: '', meta: '' };
}

/* ---------- Meta line from the entered time (owner, 2 Dec) ---------- */

/** What the meta line calls a template's entries, where its count label says it differently. */
const META_NOUN: Record<string, [string, string]> = {
  prompts: ['question', 'questions'],
  'words to act': ['word', 'words'],
  'wrong answers': ['word', 'words'],
};
const singularOf = (plural: string) => plural.replace(/ies$/, 'y').replace(/s$/, '');

/** "10 questions · 15–20 min"; without a count, the time alone. */
export function metaLine(count: { n: number; label: string } | null, time: string): string {
  const t = time.trim();
  // Slots' reels aren't what the card counts (three every time): the time alone.
  if (!count || count.n <= 0 || count.label === 'reels') return t;
  const [one, many] = META_NOUN[count.label] ?? [singularOf(count.label), count.label];
  const what = `${count.n} ${count.n === 1 ? one : many}`;
  return t ? `${what} · ${t}` : what;
}

/**
 * The minutes the app filters on, from the entered time: its upper number ("15–20 min" → 20,
 * "1 hr" → 60, "1–2 hrs" → 120, "1 hr 15 min" → 75). Null when it holds no number.
 */
export function minutesOf(time: string): number | null {
  const s = time.toLowerCase().replace(/,/g, '.');
  const hm = /(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)\b\s*(\d+)\s*(?:m|min|mins|minutes)?\b/.exec(s);
  if (hm) return Math.round(Number(hm[1]) * 60 + Number(hm[2]));
  const nums = [...s.matchAll(/\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));
  if (!nums.length) return null;
  const top = Math.max(...nums);
  const hours = /\b(h|hr|hrs|hour|hours)\b/.test(s) && !/\bmin/.test(s);
  return Math.max(1, Math.round(hours ? top * 60 : top));
}

/* ---------- Paste several ---------- */

/** One pasted line split into parts: "Question | Option 1 | Option 2". */
export const pasteLines = (text: string): string[][] =>
  text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => l.split('|').map((x) => x.trim()));
