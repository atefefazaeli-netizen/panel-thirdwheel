// Owner, 7 Dec: the import creates the pack's category_list in the order given and links each item to
// every line in its `categories`; an unknown line stops the import. Made-up entries, not real content.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import interests from '@/mocks/data/content-interests.json';
import specJson from '@/mocks/data/content-limits.json';
import { db } from '@/mocks/db';
import { renderRoute } from '@/test/utils';
import type { InterestCatalog } from '../api/types';
import { convertDataEntry } from '../lib/data-entry';
import { withoutDroppedAdvice, type ContentLimitsSpec } from '../lib/limits';

const five = (f: (n: number) => unknown) => Array.from({ length: 5 }, (_, i) => f(i + 1));
const quiz = (id: string, categories: string[]) => ({
  id,
  type: 'quiz',
  world: 'Laughs',
  category: 'Guess My Answer',
  template: 'Open answer',
  variant: 'Partner picks',
  skin: 'normal',
  title: `Quiz ${id}`,
  description: 'A line under the title.',
  time: '10 min',
  show_to: { couple_types: ['woman_man', 'two_women', 'two_men'] },
  content: { prompts: five((n) => ({ question: `Question ${n}`, helper: '' })) },
  categories,
});
const pack = (items: unknown[], category_list: unknown[]) => ({ version: 'v2', category_list, items });
const LIST = [
  { tab: 'Quiz', scope: 'Laughs', name: 'Inside jokes', order: 1 },
  { tab: 'Quiz', scope: 'Laughs', name: 'Guess my answer', order: 2 },
  { tab: 'Quiz', scope: 'All worlds', name: 'Feel closer', order: 3 },
];
const named = (tab: string, scope: string, name: string) =>
  [...db().content.categories.values()].find((c) => c.tab === tab && c.scope === scope && c.name === name);
const ctx = () => ({
  spec: withoutDroppedAdvice(specJson as unknown as ContentLimitsSpec),
  interests: interests as InterestCatalog,
  categories: [...db().content.categories.values()].map((c) => ({ ...c, itemCount: 0, liveCount: 0 })),
});

describe('Import: categories from the pack (owner, 7 Dec)', () => {
  it('reads category_list and every line, as many as the pack gives; Quiz/QUIZ in any case', () => {
    const r = convertDataEntry(
      pack(
        [
          quiz('LAU-T50', [
            'quiz › laughs › Inside jokes',
            'Quiz › Laughs › Guess my answer',
            'QUIZ › All worlds › Feel closer',
          ]),
        ],
        LIST,
      ),
      ctx(),
    );
    expect(r.blocking).toEqual([]);
    expect(r.categoryList.map((c) => c.name)).toEqual(['Inside jokes', 'Guess my answer', 'Feel closer']);
    expect(r.rows[0]!.problems).toEqual([]);
    expect(r.rows[0]!.categoryLines).toEqual([
      { tab: 'quiz', scope: 'laughs', name: 'Inside jokes' },
      { tab: 'quiz', scope: 'laughs', name: 'Guess my answer' },
      { tab: 'quiz', scope: 'all', name: 'Feel closer' },
    ]);
  });

  it('a line no category matches stops the import; another world’s line or a bad one is the item’s problem', () => {
    const r = convertDataEntry(
      pack(
        [
          quiz('LAU-T51', ['Quiz › Laughs › Not a category', 'Quiz › All worlds › Feel closer']),
          quiz('LAU-T52', ['Quiz › Know Me › A little about me', 'Play › All worlds › Who wins?', 'Laughs › x']),
        ],
        [
          ...LIST,
          { tab: 'Quiz', scope: 'Know Me', name: 'A little about me', order: 4 },
          { tab: 'Play', scope: 'All worlds', name: 'Who wins?', order: 5 },
        ],
      ),
      ctx(),
    );
    expect(r.blocking).toEqual(['Lines that match no category (never created): Quiz › Laughs › Not a category.']);
    expect(r.rows[0]!.problems).toEqual([
      'categories: “Quiz › Laughs › Not a category” isn’t in category_list or on Categories.',
    ]);
    expect(r.rows[1]!.problems).toEqual([
      'categories: “Quiz › Know Me › A little about me” is a category of another world (the item is in Laughs).',
      'categories: “Play › All worlds › Who wins?”: the item isn’t on Play.',
      'categories: “Laughs › x” isn’t written Tab › World › Category.',
    ]);
  });

  it('a line of another world that names no category is reported as unknown and stops the import (local server run, 7 Dec)', () => {
    const r = convertDataEntry(
      pack([quiz('LAU-T53', ['Quiz › Know Me › Not a real row', 'Play › All worlds › Not one either', 'Quiz › All worlds › Feel closer'])], LIST),
      ctx(),
    );
    expect(r.blocking).toEqual([
      'Lines that match no category (never created): Quiz › Know Me › Not a real row; Play › All worlds › Not one either.',
    ]);
    expect(r.rows[0]!.problems).toEqual([
      'categories: “Quiz › Know Me › Not a real row” isn’t in category_list or on Categories.',
      'categories: “Play › All worlds › Not one either” isn’t in category_list or on Categories.',
    ]);
  });

  it('Import creates the missing categories in the order given, then links each item to every line', async () => {
    const user = userEvent.setup();
    const file = pack(
      [
        quiz('LAU-T53', [
          'Quiz › Laughs › Inside jokes',
          'Quiz › Laughs › Guess my answer',
          'Quiz › All worlds › Feel closer',
        ]),
      ],
      LIST,
    );
    renderRoute('/content/import', { roles: ['content_editor'] });
    await user.upload(
      await screen.findByLabelText('Upload a JSON file'),
      new File([JSON.stringify(file)], 'Thirdwheel_DataEntry_v2.json', { type: 'application/json' }),
    );
    expect(
      await screen.findByText(/3 in category_list: 1 new, created on Import in the order given/),
    ).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Check against the server' })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: 'Check against the server' }));
    await within(await screen.findByRole('table', { name: 'Import preview' })).findByText('New item');
    await user.click(screen.getByRole('button', { name: /as drafts in review/ }));
    await screen.findByRole('list', { name: 'Import results' });

    const inside = named('quiz', 'laughs', 'Inside jokes')!;
    const guess = named('quiz', 'laughs', 'Guess my answer')!;
    const feel = named('quiz', 'all', 'Feel closer')!;
    expect([inside.order, guess.order]).toEqual([1, 2]);
    expect(named('quiz', 'laughs', 'Would you rather')!.order).toBe(3);
    await waitFor(() =>
      expect(db().content.items.get('lau-t53')!.draft!.snapshot.catalog.categories).toEqual([
        inside.id,
        guess.id,
        feel.id,
      ]),
    );
  });

  it('an unknown line: the import stops, nothing is checked or sent', async () => {
    const user = userEvent.setup();
    const file = pack([quiz('LAU-T54', ['Quiz › Laughs › Nope'])], LIST);
    renderRoute('/content/import', { roles: ['content_editor'] });
    await user.upload(
      await screen.findByLabelText('Upload a JSON file'),
      new File([JSON.stringify(file)], 'Thirdwheel_DataEntry_v2.json', { type: 'application/json' }),
    );
    const stops = await screen.findByRole('list', { name: 'Import stops' });
    expect(stops).toHaveTextContent('Quiz › Laughs › Nope');
    expect(screen.getByRole('button', { name: 'Check against the server' })).toBeDisabled();
    expect(named('quiz', 'laughs', 'Inside jokes')).toBeUndefined();
  });
});

// Data entry, 7 Dec: the v2 pack has no `category` on a quiz, Warm-up games and reels as plain lists.
describe('Import: the v2 pack as it is (data entry, 7 Dec)', () => {
  const V2_LIST = [
    { tab: 'Quiz', scope: 'Laughs', name: 'Inside jokes', order: 1 },
    { tab: 'Quiz', scope: 'Spicy', name: 'After dark', order: 1 },
    { tab: 'Quiz', scope: 'All worlds', name: 'Feel closer', order: 1 },
    { tab: 'Play', scope: 'Warm-up', name: 'First steps', order: 1 },
    { tab: 'Play', scope: 'All worlds', name: 'Easy start', order: 1 },
  ];
  const v2quiz = (id: string, world: string, skin: string, categories: string[]) => {
    const { category: _old, ...q } = quiz(id, categories);
    return { ...q, world, skin };
  };
  const slots = (id: string, world: string, reels: unknown, categories: string[]) => ({
    id,
    type: 'game',
    world,
    template: 'Slots',
    skin: 'normal',
    tabs: ['play'],
    title: `Slots ${id}`,
    description: 'A line under the title.',
    time: '10 min',
    show_to: { couple_types: ['woman_man', 'two_women', 'two_men'] },
    content: { reels, reel_labels: ['Who', 'What', 'How long'], result_line: '{1} {2} for {3}' },
    categories,
  });
  const four = (x: string) => ['1', '2', '3', '4'].map((n) => `${x}${n}`);

  it('a quiz sits in its `world` and takes its world’s categories, with no old subcategory', () => {
    const r = convertDataEntry(
      pack(
        [
          v2quiz('LAU-T60', 'Laughs', 'normal', ['Quiz › Laughs › Inside jokes', 'Quiz › All worlds › Feel closer']),
          v2quiz('SPI-T61', 'Spicy', 'spicy', ['Quiz › Spicy › After dark']),
        ],
        V2_LIST,
      ),
      ctx(),
    );
    expect(r.blocking).toEqual([]);
    const [laughs, spicy] = r.rows;
    expect(laughs!.problems).toEqual([]);
    expect(laughs!.item!.catalog).toMatchObject({ category: 'laughs' });
    expect(laughs!.item!.catalog).not.toHaveProperty('sub');
    expect(laughs!.categoryLines).toHaveLength(2);
    expect(spicy!.problems).toEqual([]);
    expect(spicy!.item!.catalog).toMatchObject({ category: 'spicy' });
  });

  it('a Warm-up game sits on Play in Warm-up and takes Play › Warm-up and Play › All worlds', () => {
    const reels = [four('m'), four('w'), four('f')];
    const r = convertDataEntry(
      pack(
        [slots('WAR-T62', 'Warm-up', reels, ['Play › Warm-up › First steps', 'Play › All worlds › Easy start'])],
        V2_LIST,
      ),
      ctx(),
    );
    const [row] = r.rows;
    expect(row!.problems).toEqual([]);
    expect(row!.item).toMatchObject({ pillar: 'play' });
    expect(row!.item!.catalog).toMatchObject({ category: 'warm-up' });
    expect(row!.categoryLines).toHaveLength(2);
  });

  it('Slots reels as plain lists keep their words; { label, words } too; an empty reel stops the item', () => {
    const plain = convertDataEntry(
      pack([slots('LAU-T63', 'Laughs', [four('m'), four('w'), four('f')], [])], V2_LIST),
      ctx(),
    ).rows[0]!;
    expect(plain.problems).toEqual([]);
    const deck = plain.item!.body!.deck as { reels: { label: string; words: string[] }[] };
    expect(deck.reels).toEqual([
      { label: 'Who', words: four('m') },
      { label: 'What', words: four('w') },
      { label: 'How long', words: four('f') },
    ]);

    const { reel_labels: _l, ...noLabels } = slots('LAU-T64', 'Laughs', [], []).content;
    const labelled = convertDataEntry(
      pack(
        [
          {
            ...slots('LAU-T64', 'Laughs', [], []),
            content: {
              ...noLabels,
              reels: [
                { label: 'Who', words: four('m') },
                { label: 'Where', words: four('w') },
                { label: 'For', words: four('f') },
              ],
            },
          },
        ],
        V2_LIST,
      ),
      ctx(),
    ).rows[0]!;
    expect(labelled.problems).toEqual([]);
    expect((labelled.item!.body!.deck as { reels: { label: string }[] }).reels.map((x) => x.label)).toEqual([
      'Who',
      'Where',
      'For',
    ]);

    const empty = convertDataEntry(pack([slots('LAU-T65', 'Laughs', [four('m'), [], four('f')], [])], V2_LIST), ctx())
      .rows[0]!;
    expect(empty.problems).toContain('reels: the where reel (reel 2) has no words.');
    expect(empty.item).toBeNull();
  });
});

describe('Import: Do › Spicy and 24 lines (server 1d6af56b)', () => {
  it('a Do › Spicy line in category_list is read; more than 24 lines on one item is that item’s problem', () => {
    const lines = Array.from({ length: 25 }, (_, i) => ({
      tab: 'Quiz',
      scope: 'Laughs',
      name: `Row ${i + 1}`,
      order: i + 1,
    }));
    const r = convertDataEntry(
      pack(
        [
          {
            ...quiz(
              'LAU-T70',
              lines.map((l) => `Quiz › Laughs › ${l.name}`),
            ),
          },
        ],
        [...lines, { tab: 'Do', scope: 'Spicy', name: 'After dark out', order: 1 }],
      ),
      ctx(),
    );
    expect(r.blocking).toEqual([]);
    expect(r.categoryList.some((c) => c.tab === 'do' && c.scope === 'spicy')).toBe(true);
    expect(r.rows[0]!.problems).toContain('categories: 25 lines; at most 24 per item.');
  });
});
