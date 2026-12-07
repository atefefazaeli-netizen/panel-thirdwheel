import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { db } from '@/mocks/db';
import { renderRoute } from '@/test/utils';

type User = ReturnType<typeof userEvent.setup>;

async function pick(user: User, tab: 'Quiz' | 'Play' | 'Do', name: RegExp) {
  await user.click(
    within(await screen.findByRole('radiogroup', { name: 'Skin' })).getByRole('radio', { name: 'Normal' }),
  );
  await user.click(within(screen.getByRole('group', { name: 'Tab' })).getByRole('button', { name: tab }));
  await user.click(within(screen.getByRole('group', { name: `${tab} templates` })).getByRole('button', { name }));
  await screen.findByRole('heading', { name: 'Where it shows' });
}
const snapshotOf = (id: string) => db().content.items.get(id)!.draft!.snapshot;

describe('Batch 1 template changes in the entry flow (owner, 2 Dec)', () => {
  it('Partner picks: a new item from Open answer, with helper lines, the ending, the time and How it works', async () => {
    const user = userEvent.setup();
    const { router } = renderRoute('/content/new', { roles: ['content_editor'] });
    await pick(user, 'Quiz', /Open answer/);
    const ways = screen.getByRole('radiogroup', { name: 'Way to play' });
    expect(within(ways).getByRole('radio', { name: 'Side by side' })).toHaveAttribute('aria-checked', 'true');
    await user.click(within(ways).getByRole('radio', { name: 'Partner picks' }));
    await waitFor(() => expect(router.state.location.search).toMatchObject({ template: 'partner-picks' }));
    await screen.findByRole('heading', { name: 'Where it shows' });

    await user.click(screen.getByRole('button', { name: 'Our ground rules' }));
    await user.type(screen.getByLabelText(/^Title/), 'Our rules');
    await user.type(screen.getByLabelText(/^Time it takes/), '10–15 min');
    await user.type(screen.getByLabelText(/^Description/), 'Write three rules, your partner keeps one');
    await user.type(screen.getByLabelText('How it works, step 1'), 'Each of you writes three short answers.');
    await user.type(screen.getByLabelText('How it works, step 2'), 'Your partner keeps one.');

    const ending = screen.getByRole('radiogroup', { name: /Ending/ });
    expect(within(ending).getByRole('radio', { name: 'Pick a favourite' })).toHaveAttribute('aria-checked', 'true');
    await user.click(within(ending).getByRole('radio', { name: 'Pick one rule (saved to Our deal breakers)' }));

    await user.click(screen.getByText('Paste several at once'));
    const box = screen.getByLabelText(/^One prompt per line/);
    expect(box).toHaveAttribute('placeholder', 'Question | Helper line');
    await user.click(box);
    await user.paste(
      [
        'What should we never do when we argue? | Three short lines.',
        'How do we share the chores?',
        'What is our rule for phones at dinner?',
        'How do we spend money we didn’t plan for?',
        'What do we do when one of us needs space? | Keep it kind.',
      ].join('\n'),
    );
    await user.click(screen.getByRole('button', { name: 'Add 5 prompts' }));
    expect(screen.getByText('Meta line:').parentElement).toHaveTextContent('5 questions · 10–15 min');

    await user.click(screen.getByRole('button', { name: 'Create and send for review' }));
    await waitFor(() => expect(db().content.items.get('test-our-rules')?.draft?.state).toBe('in_review'));
    const s = snapshotOf('test-our-rules');
    expect(s.catalog).toMatchObject({
      screen: 'partner-picks',
      type: 'partner-picks',
      meta: '5 questions · 10–15 min',
      duration: '10–15 min',
      minutes: 15,
      howItWorks: ['Each of you writes three short answers.', 'Your partner keeps one.'],
    });
    const deck = s.body.deck as { type: string; ending: string; prompts: object[] };
    expect(deck.type).toBe('partner-picks');
    expect(deck.ending).toBe('rule');
    expect(deck.prompts[0]).toEqual({ q: 'What should we never do when we argue?', helper: 'Three short lines.' });
    // A blank helper is left out.
    expect(deck.prompts[1]).toEqual({ q: 'How do we share the chores?' });
  });

  it('Act It Out: a new deck from Card deck, with the words and 45 seconds per turn to start', async () => {
    const user = userEvent.setup();
    const { router } = renderRoute('/content/new', { roles: ['content_editor'] });
    await pick(user, 'Play', /Card deck/);
    await user.click(
      within(screen.getByRole('radiogroup', { name: 'Way to play' })).getByRole('radio', { name: 'Act It Out' }),
    );
    await waitFor(() => expect(router.state.location.search).toMatchObject({ template: 'act-it-out' }));
    await user.click(
      within(await screen.findByRole('group', { name: 'Play world' })).getByRole('button', { name: 'Laughs' }),
    );
    await user.type(screen.getByLabelText(/^Title/), 'Our year');
    await user.type(screen.getByLabelText(/^Time it takes/), '15–20 min');
    expect(screen.getByLabelText(/^Seconds per turn/)).toHaveValue(45);
    await user.clear(screen.getByLabelText(/^Seconds per turn/));
    await user.type(screen.getByLabelText(/^Seconds per turn/), '60');
    await user.click(screen.getByText('Paste several at once'));
    await user.click(
      screen.getByLabelText(/^One word or phrase per line|^One words to act per line|^One word to act per line/),
    );
    await user.paste(
      [
        'Meeting the parents',
        'Our first trip',
        'Moving in',
        'Burning dinner',
        'Missing the train',
        'The rainy picnic',
      ].join('\n'),
    );
    await user.click(screen.getByRole('button', { name: /^Add 6/ }));
    await user.click(screen.getByRole('button', { name: 'Create draft' }));
    await waitFor(() => expect(db().content.items.has('test-our-year')).toBe(true));
    const s = snapshotOf('test-our-year');
    expect(s.catalog).toMatchObject({ screen: 'act-it-out', meta: '6 words · 15–20 min', minutes: 20 });
    const deck = s.body.deck as { type: string; seconds: number; prompts: object[] };
    expect(deck).toMatchObject({ type: 'act-it-out', seconds: 60 });
    expect(deck.prompts).toHaveLength(6);
    expect(deck.prompts[0]).toEqual({ answer: 'Meeting the parents' });
  });

  it('Pick a Card in the Spicy world: a light game shows there to adults with Spicy on; it starts with 5 rounds of 3 cards', async () => {
    const user = userEvent.setup();
    renderRoute('/content/new', { roles: ['content_editor'] });
    await pick(user, 'Play', /Card deck/);
    expect(screen.getAllByRole('group', { name: /^Round \d|rounds/i }).length).toBeGreaterThan(0);
    expect(screen.getAllByLabelText(/^Card tag/)).toHaveLength(15);
    expect(screen.getByLabelText(/^Cards per round/)).toHaveValue(3);
    await user.click(
      within(await screen.findByRole('group', { name: 'Play world' })).getByRole('button', { name: 'Spicy' }),
    );
    expect(
      screen.getByText('Adults with Spicy on: the game sits in the Spicy world (it plays its light version).'),
    ).toBeInTheDocument();
    await user.type(screen.getByLabelText(/^Title/), 'Late cards');
    await user.type(screen.getByLabelText(/^Time it takes/), '20–30 min');
    await user.click(screen.getByRole('button', { name: 'Create draft' }));
    await waitFor(() => expect(db().content.items.has('test-late-cards')).toBe(true));
    const s = snapshotOf('test-late-cards');
    expect(s.catalog).toMatchObject({
      only: 'spicy',
      skin: 'light',
      alsoPillars: [{ pillar: 'play', category: 'spicy' }],
      meta: '5 rounds · 20–30 min',
    });
    const deck = s.body.deck as { perRound: number; rounds: { cards: unknown[] }[] };
    expect(deck.perRound).toBe(3);
    expect(deck.rounds).toHaveLength(5);
    expect(deck.rounds.every((r) => r.cards.length === 3)).toBe(true);
  });

  it('You or Me: the question line starts as “Who’s more likely to…” and can be changed', async () => {
    const user = userEvent.setup();
    renderRoute('/content/new', { roles: ['content_editor'] });
    await pick(user, 'Quiz', /You or Me/);
    const line = screen.getByLabelText(/^Question line/);
    expect(line).toHaveValue('Who’s more likely to…');
    await user.clear(line);
    await user.type(line, 'Which of us would…');
    await user.click(screen.getByRole('button', { name: 'Bucket List' }));
    await user.type(screen.getByLabelText(/^Title/), 'Which of us');
    await user.type(screen.getByLabelText(/^Time it takes/), '5–10 min');
    await user.click(screen.getByText('Paste several at once'));
    await user.click(screen.getByLabelText(/^One statement per line/));
    await user.paste('forget a birthday\ncry at a film');
    await user.click(screen.getByRole('button', { name: /^Add 2/ }));
    await user.click(screen.getByRole('button', { name: 'Create draft' }));
    await waitFor(() => expect(db().content.items.has('test-which-of-us')).toBe(true));
    expect(snapshotOf('test-which-of-us').body.deck).toMatchObject({ ask: 'Which of us would…' });
  });
});

describe('Import: update by id or code (owner, 2 Dec)', () => {
  const item = (id: string, code?: string, title = 'Honest moments') => ({
    id,
    ...(code ? { code } : {}),
    pillar: 'quiz',
    kind: 'type-quiz',
    catalog: { title, where: ['anywhere'], category: 'laughs', minutes: 10 },
    body: { intro: 'Five honest moments', deck: { type: 'V-NH', statements: [{ q: 'slept in an airport' }] } },
  });
  const upload = async (user: User, list: unknown[]) => {
    const file = new File([JSON.stringify(list)], 'batch.json', { type: 'application/json' });
    await user.upload(await screen.findByLabelText('Upload a JSON file'), file);
  };

  const check = async (user: User) => {
    // The button waits for the lookup of existing codes.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Check against the server' })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: 'Check against the server' }));
    await waitFor(() => expect(screen.queryByText('Check against the server first')).toBeNull());
  };

  it('a data-entry id is stored as its code; the same code again updates that item, its draft only when ticked', async () => {
    const user = userEvent.setup();
    renderRoute('/content/import', { roles: ['content_editor'] });
    // An item typed in the panel earlier, with its own id and the sheet's code.
    await upload(user, [item('honest-moments', 'WAR-Q08')]);
    await check(user);
    await user.click(await screen.findByRole('button', { name: /^Import 1 as drafts/ }));
    await waitFor(() => expect(db().content.items.has('honest-moments')).toBe(true));

    // The same entry again: nothing new, so nothing is sent.
    await upload(user, [item('honest-moments', 'WAR-Q08')]);
    await check(user);
    expect(await screen.findByText('Skipped: nothing new')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /as drafts in review/ })).toBeDisabled();

    // The next batch uses the sheet's id and changes the title: it finds the item by its code.
    await upload(user, [item('WAR-Q08', undefined, 'Honest moments, again')]);
    const table = await screen.findByRole('table', { name: 'Import preview' });
    expect(await within(table).findByText('Updates the item with this code')).toBeInTheDocument();
    expect(within(table).getByText('WAR-Q08')).toBeInTheDocument();
    expect(within(table).getByText('honest-moments')).toBeInTheDocument();
    await check(user);
    // Its draft is in review: kept unless ticked.
    expect(await within(table).findByText('Skipped: keeps its current draft')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /as drafts in review/ })).toBeDisabled();
    await user.click(within(table).getByRole('checkbox', { name: 'Replace the draft of WAR-Q08' }));
    expect(within(table).getByText('Imports and replaces its draft')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Import 1 as drafts/ }));
    await waitFor(() =>
      expect(db().content.items.get('honest-moments')!.draft!.snapshot.catalog.title).toBe('Honest moments, again'),
    );
    expect(db().content.items.has('war-q08')).toBe(false);
    expect(db().content.items.get('honest-moments')!.code).toBe('WAR-Q08');
  });

  it('a data-entry file reads as it is: preview, pictures by file name, check, then the cleared items go to review', async () => {
    const user = userEvent.setup();
    renderRoute('/content/import', { roles: ['content_editor'] });
    const file = {
      version: 'v1',
      batch: 9,
      how_it_works: [{ template: 'Pick one', mode: 'Just me', steps: ['Read', 'Pick', 'See'] }],
      items: [
        {
          id: 'LAU-T01',
          type: 'quiz',
          world: 'Laughs',
          category: 'Hot Takes',
          template: 'Pick one',
          variant: '',
          skin: 'normal',
          title: 'TEST · Silly choices',
          description: 'Five silly choices.',
          image: 'images/LAU-T01.png',
          show_to: { couple_types: ['woman_man', 'two_women', 'two_men'], stages: ['new', 'building', 'long_term'] },
          interests: [],
          works_apart: true,
          content: {
            questions: Array.from({ length: 5 }, (_, i) => ({
              overline: '',
              question: `Q${i + 1}?`,
              options: ['a', 'b', 'c'],
            })),
          },
        },
        {
          id: 'LAU-T02',
          type: 'quiz',
          world: 'Not a world',
          template: 'Pick one',
          skin: 'normal',
          title: 'TEST · Broken',
          description: 'x',
          content: { questions: [] },
        },
      ],
    };
    await user.upload(
      await screen.findByLabelText('Upload a JSON file'),
      new File([JSON.stringify(file)], 'Thirdwheel_DataEntry_Batch9.json', { type: 'application/json' }),
    );
    expect(
      within(screen.getByRole('list', { name: 'File notes' })).getByText(/^how_it_works: 1 steps/),
    ).toBeInTheDocument();
    const table = await screen.findByRole('table', { name: 'Import preview' });
    expect(within(table).getByText('world: “Not a world” isn’t one of the app’s worlds.')).toBeInTheDocument();
    expect(
      within(table).getByText('Picture LAU-T01.png: not chosen (add it with Choose pictures, or later on the item)'),
    ).toBeInTheDocument();
    const png = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4, 5])], 'LAU-T01.png', {
      type: 'image/png',
    });
    await user.upload(screen.getByLabelText('Choose the pictures'), png);
    expect(within(table).getByText('Picture LAU-T01.png: chosen')).toBeInTheDocument();

    // Nothing goes until the server has checked it.
    expect(screen.getByRole('button', { name: /as drafts in review/ })).toBeDisabled();
    await check(user);
    expect(within(table).getByText('Imports as a new item')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Import 1 as drafts/ }));
    await waitFor(() => expect(db().content.items.get('lau-t01')?.draft?.state).toBe('in_review'));
    const made = db().content.items.get('lau-t01')!;
    expect(made.code).toBe('LAU-T01');
    expect(made.draft!.snapshot.catalog).toMatchObject({
      title: 'TEST · Silly choices',
      category: 'laughs',
      sub: 'Hot Takes',
      screen: 'Quiz 4',
      meta: '5 questions',
    });
    expect(String(made.draft!.snapshot.catalog.photo)).toMatch(/^content\/media\/[a-f0-9]{32}\.png$/);
    expect(db().content.items.has('lau-t02')).toBe(false);
  });
});
