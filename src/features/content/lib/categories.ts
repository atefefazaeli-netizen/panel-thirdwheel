// Explore categories managed in the panel (owner, 7 Dec, "Panel_Prompt_Categories"; docs/CONTENT_ENTRY_SERVER_NEEDS.md
// section 23). A category is a titled row on Explore: a name, a tab, a scope (one world or All worlds)
// and an order. Data entry adds, renames, reorders, switches off and deletes them, and links every
// quiz and game to them. An item stores the ids of its categories in `catalog.categories`; the first
// one of a tab is its main category there. Pure: no React, no API.

import { NIGHTS_IN_GAMES, OUT_WORLDS, PLAY_WORLDS, QUIZ_WORLDS, SPICY_WORLD, WARM_UP_WORLD, type Tab } from './entry';

export const ALL_WORLDS = 'all';
export const CATEGORY_NAME_MAX = 32;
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
  /** The world has a tile in the world row; items of a world without one never show (owner, 7 Dec). */
  tile: boolean;
}

const s = (id: string, label: string, tile = true): Scope => ({ id, label, tile });
const ALL: Scope = s(ALL_WORLDS, 'All worlds');

/** Scopes per tab, in the app's order. Do uses Do's own worlds (owner, 7 Dec), not the quiz worlds. */
export const SCOPES: Record<Tab, readonly Scope[]> = {
  quiz: [
    ALL,
    s(WARM_UP_WORLD.id, WARM_UP_WORLD.label, false),
    ...QUIZ_WORLDS.map((w) => s(w.id, w.label, w.id !== 'clear-air')),
    s(SPICY_WORLD.id, SPICY_WORLD.label),
  ],
  play: [
    ALL,
    s(WARM_UP_WORLD.id, WARM_UP_WORLD.label, false),
    ...PLAY_WORLDS.map((w) => s(w.id, w.label)),
    s(SPICY_WORLD.id, SPICY_WORLD.label),
  ],
  do: [ALL, s(NIGHTS_IN_GAMES.world, NIGHTS_IN_GAMES.worldLabel), ...OUT_WORLDS.map((w) => s(w.id, w.label))],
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

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v);
const strOf = (v: unknown) => (typeof v === 'string' ? v : '');

/**
 * The tabs an item is on and its own world on each: its home tab (`pillar` + `catalog.category`),
 * `catalog.alsoPillars` and Warm-up (`catalog.alsoIn`). On Do, Nights in is a Do game's own world,
 * whatever its quiz world (owner, 7 Dec).
 */
export function itemWorlds(pillar: Tab, catalog: Json | null | undefined): Partial<Record<Tab, string[]>> {
  const out: Partial<Record<Tab, string[]>> = {};
  const add = (tab: Tab, world: string) => {
    if (!world) return;
    const list = (out[tab] ??= []);
    if (!list.includes(world)) list.push(world);
  };
  const c = catalog ?? {};
  add(pillar, strOf(c.category));
  if (pillar !== 'do' && strOf(c.only) === 'spicy' && strOf(c.category) !== SPICY_WORLD.id) add(pillar, SPICY_WORLD.id);
  for (const a of Array.isArray(c.alsoPillars) ? c.alsoPillars : [])
    if (isObj(a) && (a.pillar === 'quiz' || a.pillar === 'play' || a.pillar === 'do')) add(a.pillar, strOf(a.category));
  if (Array.isArray(c.alsoIn) && c.alsoIn.includes(WARM_UP_WORLD.id))
    for (const t of ['quiz', 'play'] as const) if (out[t]) add(t, WARM_UP_WORLD.id);
  return out;
}

export const categoryIdsOf = (catalog: Json | null | undefined): string[] =>
  Array.isArray(catalog?.categories) ? catalog.categories.filter((x): x is string => typeof x === 'string') : [];

/**
 * Where an item's categories fall short (owner's rules, 7 Dec): on every tab it is on, one All worlds
 * category, and one in its world unless the world has no tile; never a category of another tab or
 * world. Messages say what to do.
 */
export function placementProblems(
  pillar: Tab,
  catalog: Json | null | undefined,
  all: readonly ExploreCategory[],
): string[] {
  const worlds = itemWorlds(pillar, catalog);
  const ids = categoryIdsOf(catalog);
  const picked = ids.map((id) => all.find((c) => c.id === id) ?? null);
  const out: string[] = [];
  ids.forEach((id, i) => {
    const c = picked[i];
    if (!c) out.push(`A category was deleted (${id}): pick another.`);
    else if (!worlds[c.tab]) out.push(`${lineOf(c)}: the item isn’t on ${TAB_NAME[c.tab]}.`);
    else if (c.scope !== ALL_WORLDS && !worlds[c.tab]!.includes(c.scope))
      out.push(`${lineOf(c)}: a category of another world.`);
  });
  for (const tab of Object.keys(worlds) as Tab[]) {
    const mine = picked.filter((c): c is ExploreCategory => !!c && c.tab === tab);
    if (!mine.some((c) => c.scope === ALL_WORLDS)) out.push(`${TAB_NAME[tab]}: pick one All worlds category.`);
    const tiled = worlds[tab]!.filter((w) => scopeOf(tab, w)?.tile);
    if (tiled.length && !mine.some((c) => tiled.includes(c.scope)))
      out.push(`${TAB_NAME[tab]}: pick one ${tiled.map((w) => scopeLabel(tab, w)).join(' or ')} category.`);
  }
  return out;
}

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
