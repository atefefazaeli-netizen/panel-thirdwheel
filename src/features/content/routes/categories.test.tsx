// Owner, 7 Dec: data entry adds, renames, reorders, switches off and deletes Explore categories, and
// links each item to them; the Categories screen shows the items under each one. Mock data.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { db } from '@/mocks/db';
import { renderRoute } from '@/test/utils';
import { linkProblems } from '@/mocks/content-domain';
import { errorMessage } from '@/lib/api';
import { ApiError } from '@/lib/api/errors';
import { contentApi } from '../api/content-api';
import { itemWorlds, mainOn, placementProblems, tabsWithoutCategory, type ExploreCategory } from '../lib/categories';

const cat = (id: string, tab: ExploreCategory['tab'], scope: string, name: string): ExploreCategory => ({
  id,
  tab,
  scope,
  name,
  order: 0,
  active: true,
  itemCount: 0,
  liveCount: 0,
});
const byName = (tab: string, scope: string, name: string) =>
  [...db().content.categories.values()].find((c) => c.tab === tab && c.scope === scope && c.name === name)!;
const draftCats = (id: string) => db().content.items.get(id)!.draft?.snapshot.catalog.categories;

describe('Explore categories: rules', () => {
  it('a Do game sits in Nights in on Do, whatever its world on Play', () => {
    expect(itemWorlds('do', { category: 'nights-in', alsoPillars: [{ pillar: 'play', category: 'laughs' }] })).toEqual({
      do: ['nights-in'],
      play: ['laughs'],
    });
  });

  it('any number of categories, as the pack says; never another tab’s or world’s', () => {
    const all = [
      cat('a', 'quiz', 'all', 'Easy start'),
      cat('b', 'quiz', 'laughs', 'Guess my answer'),
      cat('c', 'quiz', 'know-me', 'A little about me'),
      cat('d', 'quiz', 'laughs', 'Never have I ever'),
      cat('e', 'quiz', 'laughs', 'Hot takes'),
      cat('f', 'quiz', 'all', 'Feel closer'),
      cat('g', 'play', 'all', 'Who wins?'),
    ];
    expect(placementProblems('quiz', { category: 'laughs', categories: ['b', 'd', 'e', 'a', 'f'] }, all)).toEqual([]);
    expect(mainOn('quiz', ['d', 'b', 'a'], all)).toBe('d');
    expect(placementProblems('quiz', { category: 'laughs', categories: ['c', 'g'] }, all)).toEqual([
      'Quiz › Know Me › A little about me: a category of another world.',
      'Play › All worlds › Who wins?: the item isn’t on Play.',
    ]);
    expect(tabsWithoutCategory('quiz', { category: 'laughs' }, all)).toEqual(['quiz']);
  });

  it('reads the item’s worlds as the server does (itemPlaces, app/server 1c203545)', () => {
    // Spicy comes from the world, not from `only`; Warm-up (alsoIn) stays on the home tab.
    expect(
      itemWorlds('quiz', {
        category: 'laughs',
        only: 'spicy',
        alsoIn: ['warm-up'],
        alsoPillars: [{ pillar: 'play', category: '' }],
      }),
    ).toEqual({ quiz: ['laughs', 'warm-up'], play: [] });
    // A Do game board makes Nights in its world on Do.
    expect(
      itemWorlds('play', { category: 'laughs', alsoPillars: [{ pillar: 'do' }] }, { deck: { type: 'draw-it' } }),
    ).toEqual({
      play: ['laughs'],
      do: ['nights-in'],
    });
  });

  it('the mock refuses a link like the server: unknown id, wrong world', () => {
    const byId = new Map([
      ['c1', { id: 'c1', tab: 'do', scope: 'outdoors', name: 'Walks' }],
      ['c2', { id: 'c2', tab: 'do', scope: 'all', name: 'Who wins?' }],
    ]);
    expect(linkProblems('do', { catalog: { category: 'eat-drink', categories: ['c2', 'c1', 'cx'] } }, byId)).toEqual([
      'catalog.categories[1]: “Walks” is on do › outdoors; this item is on do › eat-drink',
      'catalog.categories[2]: no category cx',
    ]);
  });

  it('INVALID_CATEGORY says what is wrong', () => {
    const e = new ApiError('http', {
      status: 400,
      body: {
        statusCode: 400,
        message: 'This category is not valid.',
        code: 'INVALID_CATEGORY',
        details: ['name: 1 to 32 characters, one line'],
      },
    });
    expect(errorMessage(e)).toBe('This category is not valid. name: 1 to 32 characters, one line.');
  });
});

describe('Explore categories: the screen', () => {
  it('adds, renames, reorders, switches off and deletes', async () => {
    const user = userEvent.setup();
    renderRoute('/content/categories?tab=do&scope=nights-in', { roles: ['content_editor'] });
    const table = await screen.findByRole('table', { name: 'Do › Nights in categories' });
    expect(within(table).getAllByText('Empty, hidden in app')).toHaveLength(4);

    await user.type(screen.getByLabelText('New category in Nights in'), 'Quiet nights');
    await user.click(screen.getByRole('button', { name: 'Add category' }));
    await waitFor(() => expect(byName('do', 'nights-in', 'Quiet nights').order).toBe(5));

    // Same name twice in one world is refused.
    await user.type(screen.getByLabelText('New category in Nights in'), 'quiet NIGHTS');
    await user.click(screen.getByRole('button', { name: 'Add category' }));
    expect(await screen.findByText('Nights in on Do already has “quiet NIGHTS”.')).toBeInTheDocument();

    await user.click(await screen.findByRole('button', { name: 'Move Quiet nights up' }));
    await waitFor(() => expect(byName('do', 'nights-in', 'Quiet nights').order).toBe(4));

    await user.click(screen.getByRole('button', { name: 'Rename Quiet nights' }));
    const dialog = await screen.findByRole('alertdialog');
    const input = within(dialog).getByLabelText('Name');
    await user.clear(input);
    await user.type(input, 'Cosy nights');
    await user.click(within(dialog).getByRole('button', { name: 'Rename' }));
    await waitFor(() => expect(byName('do', 'nights-in', 'Cosy nights')).toBeTruthy());

    await user.click(await screen.findByRole('switch', { name: 'Cosy nights active' }));
    await waitFor(() => expect(byName('do', 'nights-in', 'Cosy nights').active).toBe(false));
    expect(await screen.findByText('Switched off, hidden in app')).toBeInTheDocument();

    // The server says 400 INVALID_CATEGORY for a bad name; the mock does too.
    await expect(contentApi.createCategory({ tab: 'do', scope: 'nowhere', name: 'X' })).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_CATEGORY',
    });

    await user.click(screen.getByRole('button', { name: 'Delete Cosy nights' }));
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete category' }));
    await waitFor(() => expect(byName('do', 'nights-in', 'Cosy nights')).toBeUndefined());
  });

  it('a reviewer sees the categories but can’t change them', async () => {
    renderRoute('/content/categories', { roles: ['content_reviewer'] });
    expect(await screen.findByRole('table', { name: 'Quiz › All worlds categories' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add category' })).not.toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Easy start active' })).toBeDisabled();
  });
});

describe('Explore categories: linking an item', () => {
  it('links on the item, lists it under the category, and a full category can’t be deleted', async () => {
    const user = userEvent.setup();
    const { unmount } = renderRoute('/content/guess-my-order?tab=catalog', { roles: ['content_editor'] });
    const quiz = await screen.findByTestId('categories-field');
    expect(
      within(quiz).getByText('No category on Quiz yet: the item shows in no titled row there.'),
    ).toBeInTheDocument();
    await user.click(within(quiz).getByRole('checkbox', { name: 'Quiz › Laughs › Guess my answer' }));
    await user.click(within(quiz).getByRole('checkbox', { name: 'Quiz › All worlds › Easy start' }));
    expect(within(quiz).queryByText(/No category on Quiz yet/)).not.toBeInTheDocument();
    expect(within(quiz).getByText('Main on Quiz')).toBeInTheDocument();
    // As many as the pack says: a second Laughs category and a second All worlds one.
    await user.click(within(quiz).getByRole('checkbox', { name: 'Quiz › Laughs › Hot takes' }));
    await user.click(within(quiz).getByRole('checkbox', { name: 'Quiz › All worlds › Feel closer' }));
    expect(within(quiz).getByRole('checkbox', { name: 'Quiz › All worlds › Easy start' })).toBeChecked();
    await user.click(within(quiz).getByRole('checkbox', { name: 'Quiz › Laughs › Hot takes' }));
    await user.click(within(quiz).getByRole('checkbox', { name: 'Quiz › All worlds › Feel closer' }));
    expect(within(quiz).queryByText('The server refuses to save these: untick them.')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    const guess = byName('quiz', 'laughs', 'Guess my answer').id;
    const easy = byName('quiz', 'all', 'Easy start').id;
    await waitFor(() => expect(draftCats('guess-my-order')).toEqual([guess, easy]));
    unmount();

    renderRoute('/content/categories?tab=quiz&scope=laughs', { roles: ['content_editor'] });
    const row = await screen.findByTestId(`category-${guess}`);
    expect(within(row).getAllByRole('cell')[2]).toHaveTextContent(/^1$/);
    expect(within(row).getByText('Nothing live yet, hidden in app')).toBeInTheDocument();
    await user.click(within(row).getByRole('button', { name: 'Show the items in Guess my answer' }));
    const items = await screen.findByRole('list', { name: 'Items in Guess my answer' });
    expect(within(items).getByText('Guess My Order')).toBeInTheDocument();

    await user.click(within(row).getByRole('button', { name: 'Delete Guess my answer' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('“Guess my answer” has 1 item')).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Delete category' })).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    await user.click(within(items).getByRole('button', { name: 'Remove Guess My Order from Guess my answer' }));
    await waitFor(() => expect(draftCats('guess-my-order')).toEqual([easy]));
  });

  it('the content list filters by category and shows the placement', async () => {
    const guess = byName('quiz', 'laughs', 'Guess my answer').id;
    const item = db().content.items.get('guess-my-order')!;
    db().content.items.set(item.id, {
      ...item,
      live: { ...item.live!, catalog: { ...item.live!.catalog, categories: [guess] } },
    });
    renderRoute(`/content?categoryId=${guess}`, { roles: ['content_editor'] });
    const table = await screen.findByRole('table', { name: 'Content items' });
    await waitFor(() => expect(within(table).getAllByRole('row')).toHaveLength(2));
    expect(within(table).getByText('Guess My Order')).toBeInTheDocument();
    expect(await within(table).findByText('Quiz › Laughs › Guess my answer')).toBeInTheDocument();
  });

  it('a new Scratch on Do links Do › Nights in and Do › All worlds in step 3', async () => {
    const user = userEvent.setup();
    renderRoute('/content/new', { roles: ['content_editor'] });
    await user.click(
      within(await screen.findByRole('radiogroup', { name: 'Skin' })).getByRole('radio', { name: 'Normal' }),
    );
    await user.click(within(screen.getByRole('group', { name: 'Tab' })).getByRole('button', { name: 'Do' }));
    await user.click(
      within(screen.getByRole('group', { name: 'Do templates' })).getByRole('button', { name: /Scratch/ }),
    );
    const field = await screen.findByTestId('categories-field');
    await user.click(within(field).getByRole('checkbox', { name: 'Do › Nights in › Spin and dare' }));
    await user.click(within(field).getByRole('checkbox', { name: 'Do › All worlds › Who wins?' }));
    await user.type(screen.getByLabelText(/^Title/), 'Scratch in rows');
    await user.type(screen.getByLabelText(/^Time it takes/), '10 min');
    await user.click(screen.getByRole('button', { name: 'Create draft' }));
    await waitFor(() => expect(db().content.items.has('test-scratch-in-rows')).toBe(true));
    expect(db().content.items.get('test-scratch-in-rows')!.draft!.snapshot.catalog.categories).toEqual([
      byName('do', 'nights-in', 'Spin and dare').id,
      byName('do', 'all', 'Who wins?').id,
    ]);
  });
});

// Server 1d6af56b (owner, 7 Dec): Warm-up items show in their categories to couples 0 to 1 year;
// Do has a Spicy scope; at most 24 links per item.
describe('Explore categories: Warm-up, Do › Spicy, 24 links', () => {
  it('the scopes match the server’s CATEGORY_SCOPES, Warm-up with its note', async () => {
    const { SCOPES } = await import('../lib/categories');
    expect(SCOPES.do.map((x) => x.id)).toEqual([
      'all',
      'nights-in',
      'eat-drink',
      'spicy',
      'events',
      'outdoors',
      'move',
      'make',
      'relax',
      'getaways',
      'send',
      'family',
    ]);
    for (const tab of ['quiz', 'play'] as const) {
      const warm = SCOPES[tab].find((x) => x.id === 'warm-up')!;
      expect(warm).toMatchObject({ tile: true, note: 'Shows only to couples together 0 to 1 year.' });
    }
    expect(SCOPES.quiz.find((x) => x.id === 'clear-air')!.tile).toBe(false);
    expect(SCOPES.play.some((x) => x.id === 'shelf')).toBe(false);
  });

  it('the Categories screen says who sees Warm-up, and Do › Spicy takes a category', async () => {
    const user = userEvent.setup();
    renderRoute('/content/categories?tab=quiz&scope=warm-up', { roles: ['content_editor'] });
    expect(await screen.findByText('Shows only to couples together 0 to 1 year.')).toBeInTheDocument();
    expect(screen.queryByText(/never show in a category/)).not.toBeInTheDocument();
    await expect(
      contentApi.createCategory({ tab: 'do', scope: 'spicy', name: 'After dark out' }),
    ).resolves.toMatchObject({
      tab: 'do',
      scope: 'spicy',
    });
    await user.selectOptions(screen.getByLabelText('World'), 'clear-air');
    expect(
      await screen.findByText('Connect again items never show in a category, not even in All worlds.'),
    ).toBeInTheDocument();
  });

  it('a Warm-up quiz offers Quiz › Warm-up; ticking stops at 24', async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 25 }, (_, i) => `Warm ${i + 1}`);
    many.forEach((name, order) => {
      const id = `c${(0xf00 + order).toString(16).padStart(12, '0')}`;
      const at = new Date().toISOString();
      db().content.categories.set(id, {
        id,
        tab: 'quiz',
        scope: 'warm-up',
        name,
        order,
        active: true,
        createdAt: at,
        updatedAt: at,
      });
    });
    const item = db().content.items.get('guess-my-order')!;
    const draft = item.draft?.snapshot ?? item.live!;
    db().content.items.set(item.id, {
      ...item,
      live: { ...item.live!, catalog: { ...item.live!.catalog, category: 'warm-up', alsoIn: [], alsoPillars: [] } },
      draft: item.draft
        ? {
            ...item.draft,
            snapshot: { ...draft, catalog: { ...draft.catalog, category: 'warm-up', alsoIn: [], alsoPillars: [] } },
          }
        : null,
    });
    renderRoute('/content/guess-my-order?tab=catalog', { roles: ['content_editor'] });
    const field = await screen.findByTestId('categories-field');
    expect(within(field).getByText('In Warm-up')).toBeInTheDocument();
    for (const name of many.slice(0, 24))
      await user.click(within(field).getByRole('checkbox', { name: `Quiz › Warm-up › ${name}` }));
    expect(within(field).getByRole('checkbox', { name: 'Quiz › Warm-up › Warm 25' })).toBeDisabled();
    expect(within(field).getByRole('checkbox', { name: 'Quiz › All worlds › Easy start' })).toBeDisabled();
    expect(
      within(field).getByText('24 categories, the most an item can have: untick one to pick another.'),
    ).toBeInTheDocument();
  }, 30_000);
});
