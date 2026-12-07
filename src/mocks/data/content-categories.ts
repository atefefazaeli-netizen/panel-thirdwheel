// Mock Explore categories (owner, 7 Dec). The live server starts with none: the content pack's
// `category_list` loads them. These stand in so the panel's screens have something to show.
import type { Tab } from '@/features/content/lib/entry';

export interface StoredCategory {
  id: string;
  tab: Tab;
  scope: string;
  name: string;
  order: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

/** The 9 All worlds sections on Quiz, Play and Do (owner, 7 Dec; Feel closer added the same day). */
export const ALL_WORLDS_SECTIONS = [
  'Easy start',
  'How well do you know me?',
  'Never told you this',
  'Feel closer',
  'Story time',
  'Make them blush',
  'Make it up',
  'Who wins?',
  'Up on your feet',
];
/** Do › Nights in: the play styles (owner, 7 Dec). */
export const NIGHTS_IN_STYLES = ['Guess each other', 'Draw it, act it', 'Spin and dare', 'Head to head'];

const SEED: [Tab, string, string[]][] = [
  ['quiz', 'all', ALL_WORLDS_SECTIONS],
  ['quiz', 'laughs', ['Guess my answer', 'Would you rather', 'Hot takes']],
  ['quiz', 'know-me', ['A little about me', 'Life before we met']],
  ['play', 'all', ALL_WORLDS_SECTIONS],
  ['play', 'laughs', ['Quick laughs']],
  ['do', 'all', ALL_WORLDS_SECTIONS],
  ['do', 'nights-in', NIGHTS_IN_STYLES],
];

let n = 0;
// Like the server: "c" + 12 hex, made by the server, never changes.
export const categoryId = () => `c${(++n).toString(16).padStart(12, '0')}`;

export function seedCategories(at: string): Map<string, StoredCategory> {
  n = 0;
  const out = new Map<string, StoredCategory>();
  for (const [tab, scope, names] of SEED)
    names.forEach((name, order) => {
      const id = categoryId();
      out.set(id, { id, tab, scope, name, order: order + 1, active: true, createdAt: at, updatedAt: at });
    });
  return out;
}
