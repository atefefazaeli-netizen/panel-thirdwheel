// Explore categories managed in the panel (owner, 7 Dec, "Panel_Prompt_Categories"; docs/CONTENT_ENTRY_SERVER_NEEDS.md
// section 23). A category is a titled row on Explore: a name, a tab, a scope (one world or All worlds)
// and an order. Data entry adds, renames, reorders, switches off and deletes them, and links every
// quiz and game to them. An item stores the ids of its categories in `catalog.categories`; the first
// one of a tab is its main category there. Pure: no React, no API.

import { NIGHTS_IN_GAMES, OUT_WORLDS, PLAY_WORLDS, QUIZ_WORLDS, SPICY_WORLD, WARM_UP_WORLD, type Tab } from './entry';

export const ALL_WORLDS = 'all';
export const CATEGORY_NAME_MAX = 32;
/** Links per item (server CATEGORY_LINKS_MAX); more is 400 INVALID_CONTENT on save. */
export const CATEGORY_LINKS_MAX = 24;
export const LINE_SEP = ' › ';

export interface ExploreCategory {
  id: string;
  tab: Tab;
  /** A world id, or `all` (All worlds: shows when no world is selected). */
  scope: string;
  name: string;
  order: number;
  active: boolean;
  /** Items linked to it, draft or live. */
  itemCount: number;
  /** Live items linked to it: the app only shows a category with something live to show. */
  liveCount: number;
}

export interface Scope {
  id: string;
  label: string;
  /** Its items show in categories. Connect again: never (owner, 7 Dec). */
  tile: boolean;
  /** Who sees it, when not everyone. */
  note?: string;
}

const s = (id: string, label: string, tile = true, note?: string): Scope => ({
  id,
  label,
  tile,
  ...(note ? { note } : {}),
});
/** Owner, 7 Dec (server 1d6af56b): Warm-up items show in their categories to couples together 0 to 1 year only. */
const WARM_UP_NOTE = 'Shows only to couples together 0 to 1 year.';
const ALL: Scope = s(ALL_WORLDS, 'All worlds');

/** Scopes per tab, in the app's order. Do uses Do's own worlds (owner, 7 Dec), not the quiz worlds. */
export const SCOPES: Record<Tab, readonly Scope[]> = {
  quiz: [
    ALL,
    s(WARM_UP_WORLD.id, WARM_UP_WORLD.label, true, WARM_UP_NOTE),
    ...QUIZ_WORLDS.map((w) => s(w.id, w.label, w.id !== 'clear-air')),
    s(SPICY_WORLD.id, SPICY_WORLD.label),
  ],
  play: [
    ALL,
    s(WARM_UP_WORLD.id, WARM_UP_WORLD.label, true, WARM_UP_NOTE),
    ...PLAY_WORLDS.map((w) => s(w.id, w.label)),
    s(SPICY_WORLD.id, SPICY_WORLD.label),
  ],
  // In the server's order (CATEGORY_SCOPES.do): Spicy comes after Eat & drink. Play › Shelf has none:
  // the app never shows categories on the Shelf tile.
  do: [
    ALL,
    s(NIGHTS_IN_GAMES.world, NIGHTS_IN_GAMES.worldLabel),
    ...OUT_WORLDS.flatMap((w) =>
      w.id === 'eat-drink' ? [s(w.id, w.label), s(SPICY_WORLD.id, SPICY_WORLD.label)] : [s(w.id, w.label)],
    ),
  ],
};

export const scopeOf = (tab: Tab, id: string) => SCOPES[tab].find((x) => x.id === id);
export const scopeLabel = (tab: Tab, id: string) => scopeOf(tab, id)?.label ?? id;

const norm = (v: string) => v.trim().toLowerCase().replace(/\s+/g, ' ');
export const sameName = (a: string, b: string) => norm(a) === norm(b);

/** What's wrong with a new or renamed category's name, or null. Unique within its tab and scope. */
export function categoryNameProblem(
  name: string,
  tab: Tab,
  scope: string,
  all: readonly ExploreCategory[],
  selfId?: string,
): string | null {
  const n = name.trim();
  if (!n) return 'Name it.';
  if (n.length > CATEGORY_NAME_MAX) return `At most ${CATEGORY_NAME_MAX} characters (this has ${n.length}).`;
  if (/[\r\n›]/.test(n)) return 'One line, without “›”.';
  if (all.some((c) => c.id !== selfId && c.tab === tab && c.scope === scope && sameName(c.name, n)))
    return `${scopeLabel(tab, scope)} on ${TAB_NAME[tab]} already has “${n}”.`;
  return null;
}

export const TAB_NAME: Record<Tab, string> = { quiz: 'Quiz', play: 'Play', do: 'Do' };

/** "Quiz › Laughs › Guess my answer". */
export const lineOf = (c: Pick<ExploreCategory, 'tab' | 'scope' | 'name'>) =>
  [TAB_NAME[c.tab], scopeLabel(c.tab, c.scope), c.name].join(LINE_SEP);

export interface CategoryLine {
  tab: Tab;
  scope: string;
  name: string;
}

/** Reads "Tab › Scope › Category" (any letter case; › or >), as the content pack writes it. */
export function parseLine(line: string): CategoryLine | string {
  const parts = line.split(/\s*[›>]\s*/).map((x) => x.trim());
  if (parts.length !== 3 || parts.some((x) => !x)) return `“${line}” isn’t written Tab › World › Category.`;
  const [t, sc, name] = parts as [string, string, string];
  const tab = (Object.keys(TAB_NAME) as Tab[]).find((k) => sameName(TAB_NAME[k], t));
  if (!tab) return `“${line}”: “${t}” isn’t Quiz, Play or Do.`;
  const scope = SCOPES[tab].find((x) => sameName(x.label, sc) || sameName(x.id, sc));
  if (!scope) return `“${line}”: “${sc}” isn’t a ${TAB_NAME[tab]} world or All worlds.`;
  return { tab, scope: scope.id, name };
}

export const sameLine = (a: CategoryLine, b: CategoryLine) =>
  a.tab === b.tab && a.scope === b.scope && sameName(a.name, b.name);

/** The category a line names, or null. */
export const findCategory = (all: readonly ExploreCategory[], l: CategoryLine): ExploreCategory | null =>
  all.find((c) => sameLine(c, l)) ?? null;

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v);
const strOf = (v: unknown) => (typeof v === 'string' ? v : '');

/** The boards a game plays on Do (server DO_GAME_SCREENS, app/server 1c203545). */
export const DO_GAME_SCREENS: readonly string[] = [
  'spin-and-play',
  'date-slots',
  'scratch-and-do',
  'pick-a-card',
  'beat-the-clock',
  'draw-it',
  'rock-paper-scissors',
  'act-it-out',
];

/**
 * The tabs an item is on and its own worlds on each, exactly as the server reads them (`itemPlaces`,
 * app/server 1c203545): its home tab (`pillar`) with `catalog.category` and every `catalog.alsoIn`
 * world, and each `catalog.alsoPillars` entry's tab and category. A tab with no world is still a tab
 * the item is on (All worlds fits). On Do, Nights in counts as a Do game's own world (`catalog.screen`
 * or `body.deck.type` a Do game board, owner 7 Dec).
 */
export function itemWorlds(
  pillar: Tab,
  catalog: Json | null | undefined,
  body?: Json | null,
): Partial<Record<Tab, string[]>> {
  const out: Partial<Record<Tab, string[]>> = {};
  const add = (tab: unknown, world: unknown) => {
    if (tab !== 'quiz' && tab !== 'play' && tab !== 'do') return;
    const list = (out[tab] ??= []);
    if (typeof world === 'string' && world && !list.includes(world)) list.push(world);
  };
  const c = catalog ?? {};
  add(pillar, c.category);
  if (Array.isArray(c.alsoIn)) for (const w of c.alsoIn) add(pillar, w);
  if (Array.isArray(c.alsoPillars)) for (const a of c.alsoPillars) if (isObj(a)) add(a.pillar, a.category);
  const deck = isObj(body?.deck) ? body.deck.type : undefined;
  const game = DO_GAME_SCREENS.includes(strOf(c.screen)) || DO_GAME_SCREENS.includes(strOf(deck));
  if (game && out.do) add('do', NIGHTS_IN_GAMES.world);
  return out;
}

export const categoryIdsOf = (catalog: Json | null | undefined): string[] =>
  Array.isArray(catalog?.categories) ? catalog.categories.filter((x): x is string => typeof x === 'string') : [];

/**
 * What's wrong with an item's categories (owner, 7 Dec): the content pack decides how many and which,
 * so there is no count rule. A category must be on a tab the item is on, in its own world or All worlds.
 */
export function placementProblems(
  pillar: Tab,
  catalog: Json | null | undefined,
  all: readonly ExploreCategory[],
  body?: Json | null,
): string[] {
  const worlds = itemWorlds(pillar, catalog, body);
  const out: string[] = [];
  const n = categoryIdsOf(catalog).length;
  if (n > CATEGORY_LINKS_MAX) out.push(`${n} categories: at most ${CATEGORY_LINKS_MAX} per item.`);
  for (const id of categoryIdsOf(catalog)) {
    const c = all.find((x) => x.id === id);
    if (!c) out.push(`A category was deleted (${id}): pick another.`);
    else if (!worlds[c.tab]) out.push(`${lineOf(c)}: the item isn’t on ${TAB_NAME[c.tab]}.`);
    else if (c.scope !== ALL_WORLDS && !worlds[c.tab]!.includes(c.scope))
      out.push(`${lineOf(c)}: a category of another world.`);
  }
  return out;
}

/** Tabs the item is on with no category yet: it shows in no titled row there (a note, not a rule). */
export const tabsWithoutCategory = (
  pillar: Tab,
  catalog: Json | null | undefined,
  all: readonly ExploreCategory[],
  body?: Json | null,
) =>
  (Object.keys(itemWorlds(pillar, catalog, body)) as Tab[]).filter(
    (tab) => !categoryIdsOf(catalog).some((id) => all.find((c) => c.id === id)?.tab === tab),
  );

/** The item's main category on a tab: the first one linked there. */
export const mainOn = (tab: Tab, ids: readonly string[], all: readonly ExploreCategory[]) =>
  ids.find((id) => all.find((c) => c.id === id)?.tab === tab);

/** "Quiz › Laughs › Guess my answer · Quiz › All worlds › Easy start", for the list's Placement column. */
export const placementText = (ids: readonly string[], all: readonly ExploreCategory[]) =>
  ids
    .map((id) => all.find((c) => c.id === id))
    .filter((c): c is ExploreCategory => !!c)
    .map(lineOf)
    .join(' · ');

/** What the Categories screen says about a category's place in the app. */
export function categoryStatus(c: ExploreCategory): string | null {
  if (!c.active) return 'Switched off, hidden in app';
  if (!c.itemCount) return 'Empty, hidden in app';
  if (!c.liveCount) return 'Nothing live yet, hidden in app';
  return null;
}
