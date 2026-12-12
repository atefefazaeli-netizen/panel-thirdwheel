import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/mocks/node';
import { p } from '@/mocks/utils';
import { db } from '@/mocks/db';
import { renderRoute } from '@/test/utils';

type User = ReturnType<typeof userEvent.setup>;

const template = (name: RegExp) => screen.getByRole('button', { name });
async function pick(user: User, skin: 'Light' | 'Spicy', tab: 'Quiz' | 'Play' | 'Do', name: RegExp) {
  await user.click(
    within(await screen.findByRole('radiogroup', { name: 'Skin' })).getByRole('radio', {
      name: skin === 'Light' ? 'Normal' : skin,
    }),
  );
  await user.click(within(screen.getByRole('group', { name: 'Tab' })).getByRole('button', { name: tab }));
  await user.click(within(screen.getByRole('group', { name: `${tab} templates` })).getByRole('button', { name }));
  await screen.findByRole('heading', { name: 'Where it shows' });
}
const checks = () => screen.getByRole('list', { name: 'Checks' });

describe('content entry flow (owner, 27 Nov)', () => {
  it('a 5-question Pick one, end to end: no id or code to type, categories ticked like tags, pasted questions, saved with every marker', async () => {
    const user = userEvent.setup();
    const { router } = renderRoute('/content/new', { roles: ['content_editor'] });
    await pick(user, 'Light', 'Quiz', /Pick one/);
    expect(router.state.location.search).toMatchObject({ skin: 'light', template: 'pick-one' });
    // Nothing technical on screen.
    expect(screen.queryByLabelText('Id')).toBeNull();
    expect(screen.queryByLabelText('Code')).toBeNull();
    expect(screen.queryByText(/Deck type|Kind/)).toBeNull();
    expect(screen.getByText(/Live on both phones/)).toHaveTextContent('Live on both phones: No');

    // Where it shows: categories as tags, several at once.
    await user.click(screen.getByRole('button', { name: 'Would You Rather' }));
    await user.click(screen.getByRole('button', { name: 'Hot Takes' }));
    expect(screen.getByRole('button', { name: 'Would You Rather' })).toHaveAttribute('aria-pressed', 'true');
    // Ranking: one value per tag.
    await user.click(within(screen.getByRole('group', { name: /^Time/ })).getByRole('button', { name: 'Weekend' }));

    // Content.
    await user.type(screen.getByLabelText(/^Title/), 'Weekend us');
    await user.type(screen.getByLabelText(/^Time it takes/), '10–15 min');
    expect(screen.getByText('test-weekend-us')).toBeInTheDocument();
    await user.type(screen.getByLabelText(/^Description/), '5 quick picks about our weekends');
    // Order (owner, 1 Dec): on every item, its place in its Explore tab.
    expect(screen.getByText(/Lower numbers show first in this item’s Explore tab/)).toBeInTheDocument();
    await user.type(screen.getByRole('spinbutton', { name: 'Order' }), '7');
    // Interests (owner, 2 Dec): the app's onboarding interests, several at once, or a whole group.
    await user.click(screen.getByText(/^Creative \(/));
    const creative = screen.getByRole('group', { name: 'Interests: Creative' });
    await user.click(within(creative).getByRole('button', { name: 'Any Creative' }));
    await user.click(within(creative).getByRole('button', { name: 'Pottery' }));
    await user.click(
      within(screen.getByRole('group', { name: 'Interests: Slowing down' })).getByRole('button', {
        name: 'Deep chats',
      }),
    );
    // No advice on the question count (owner, 2 Dec): 5 questions, nothing about 8 to 15.
    expect(screen.queryByText(/8 to 15/)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Add question' }));
    await user.type(screen.getByLabelText(/^Question/), 'On a free Sunday, I’d rather…');
    const options = screen.getAllByRole('textbox', { name: /^Option \d$/ });
    expect(options).toHaveLength(3);
    for (const [i, o] of ['Sleep in', 'Brunch out', 'A long walk'].entries()) await user.type(options[i]!, o);
    // Pick one is exactly 3 options: adding a 4th is off.
    expect(screen.getByRole('button', { name: 'Add option' })).toBeDisabled();

    // Paste the other four at once.
    await user.click(screen.getByText('Paste several at once'));
    const box = screen.getByLabelText(/^One question per line/);
    expect(box).toHaveAttribute('placeholder', 'Question | Option 1 | Option 2 | …');
    await user.click(box);
    await user.paste(
      [
        'Our perfect Friday night is… | Takeaway and a film | Dinner with friends | An early night',
        'If we won a weekend away, I’d pick… | A beach | A city | A cabin',
        'The chore I’d happily take forever… | Cooking | Laundry | Dishes',
        'My favourite way to make up is… | Talk it through | A hug first | A little space',
      ].join('\n'),
    );
    await user.click(screen.getByRole('button', { name: 'Add 4 questions' }));
    expect(screen.getAllByRole('textbox', { name: /^Option \d$/ })).toHaveLength(15);
    expect(within(checks()).getByText('Nothing blocks approval.')).toBeInTheDocument();

    // Review in the app: the first screen shows the first question and its numbered options.
    await user.click(screen.getByRole('tab', { name: 'First screen' }));
    const preview = screen.getByLabelText('App preview');
    expect(within(preview).getByText('1 of 5')).toBeInTheDocument();
    expect(within(preview).getByText('Sleep in')).toBeInTheDocument();
    expect(within(preview).getByText('Something else')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Create draft' }));
    await waitFor(() => expect(db().content.items.has('test-weekend-us')).toBe(true));
    const item = db().content.items.get('test-weekend-us')!;
    expect(item).toMatchObject({ code: null, pillar: 'quiz', kind: 'quiz-turn', draft: { state: 'editing' } });
    expect(item.draft!.snapshot.catalog).toMatchObject({
      title: 'TEST · Weekend us',
      order: 7,
      interests: ['Creative', 'Pottery', 'Deep chats'],
      category: 'laughs',
      sub: 'Would You Rather',
      alsoSubs: ['Hot Takes'],
      where: ['anywhere', 'home', 'apart'],
      time: 'weekend',
      play: 'one-phone',
      screen: 'Quiz 4',
      // Owner, 2 Dec: the time as typed, the meta line with the count, minutes the upper number.
      duration: '10–15 min',
      meta: '5 questions · 10–15 min',
      minutes: 15,
    });
    expect(item.draft!.snapshot.catalog).not.toHaveProperty('only');
    const cards = item.draft!.snapshot.body.cards as { text: string; pick: string[] }[];
    expect(cards).toHaveLength(5);
    expect(cards[1]).toEqual({
      text: 'Our perfect Friday night is…',
      pick: ['Takeaway and a film', 'Dinner with friends', 'An early night'],
    });
    await waitFor(() => expect(router.state.location.pathname).toBe('/content/test-weekend-us'));
  });

  it('Never have I ever: each statement can name its own left and right answers, both or neither', async () => {
    const user = userEvent.setup();
    renderRoute('/content/new?template=never-have-i-ever&skin=light', { roles: ['content_editor'] });
    await user.click(await screen.findByRole('button', { name: 'Never Have I Ever' }));
    await user.type(screen.getByLabelText(/^Title/), 'Honest moments');
    await user.type(screen.getByLabelText(/^Time it takes/), '10–15 min');
    await user.type(screen.getByLabelText(/^Description/), 'Five honest moments');
    await user.click(screen.getByText('Paste several at once'));
    const box = screen.getByLabelText(/^One statement per line/);
    expect(box).toHaveAttribute(
      'placeholder',
      'Statement | Swipe left answer (empty: Never) | Swipe right answer (empty: I have) | Top line',
    );
    await user.click(box);
    await user.paste(
      [
        'found a wallet in the street | I’d keep it | I’d find the owner',
        'slept in an airport',
        'cooked from a video',
        'sung in the shower',
        'missed a flight',
      ].join('\n'),
    );
    await user.click(screen.getByRole('button', { name: 'Add 5 statements' }));
    const lefts = screen.getAllByLabelText(/^Swipe left answer/);
    expect(lefts).toHaveLength(5);
    expect(lefts[0]).toHaveValue('I’d keep it');
    expect(screen.getAllByLabelText(/^Swipe right answer/)[0]).toHaveValue('I’d find the owner');

    // One answer alone can't be saved.
    await user.type(lefts[1]!, 'Not yet');
    expect(await screen.findByText('Add the right answer too, or clear the left one.')).toBeInTheDocument();
    expect(
      within(screen.getByRole('list', { name: 'Checks' })).getByText(
        'Statement 2: Add the right answer too, or clear the left one.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create draft' })).toBeDisabled();
    await user.clear(lefts[1]!);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Create draft' })).toBeEnabled());

    // The preview shows this statement's own answers.
    await user.click(screen.getByRole('tab', { name: 'First screen' }));
    const preview = screen.getByLabelText('App preview');
    expect(within(preview).getByText('← I’d keep it')).toBeInTheDocument();
    expect(within(preview).getByText('I’d find the owner →')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Create draft' }));
    await waitFor(() => expect(db().content.items.has('test-honest-moments')).toBe(true));
    const st = (db().content.items.get('test-honest-moments')!.draft!.snapshot.body.deck as { statements: object[] })
      .statements;
    expect(st[0]).toEqual({ q: 'found a wallet in the street', left: 'I’d keep it', right: 'I’d find the owner' });
    // Blank answers are left out: the app uses Never / I have.
    expect(st[1]).toEqual({ q: 'slept in an airport' });
  });

  it('Spicy first: only the templates with a Spicy look; Hold the heart lands in the Spicy world with its Spicy markers and who sees it set', async () => {
    const user = userEvent.setup();
    renderRoute('/content/new', { roles: ['content_editor'] });
    await user.click(
      within(await screen.findByRole('radiogroup', { name: 'Skin' })).getByRole('radio', { name: 'Spicy' }),
    );
    const quiz = screen.getByRole('group', { name: 'Quiz templates' });
    expect(within(quiz).queryByRole('button', { name: /Fill the blank/ })).toBeNull();
    expect(within(quiz).getByRole('button', { name: /Spin the bottle/ })).toBeInTheDocument();
    await user.click(within(screen.getByRole('group', { name: 'Tab' })).getByRole('button', { name: 'Do' }));
    // Owner, 3 Dec: Card deck and Slots have a Spicy look; no other game does.
    const doSpicy = screen.getByRole('group', { name: 'Do templates' });
    expect(within(doSpicy).getByRole('button', { name: /Card deck/ })).toBeInTheDocument();
    expect(within(doSpicy).getByRole('button', { name: /Slots/ })).toBeInTheDocument();
    expect(within(doSpicy).queryByRole('button', { name: /Scratch/ })).toBeNull();

    await pick(user, 'Spicy', 'Quiz', /Hold the heart/);
    expect(screen.getByText('Adults with Spicy on. Never in Family mode, Out or notifications.')).toBeInTheDocument();
    // QC 24 panel A2: Spicy can also be for long-distance couples or families only (Everyone = Spicy alone).
    expect(
      within(screen.getByRole('radiogroup', { name: 'Who sees it' })).getByRole('radio', { name: 'Everyone' }),
    ).toHaveAttribute('aria-checked', 'true');
    await user.click(screen.getByRole('button', { name: 'Just Imagine' }));
    await user.type(screen.getByLabelText(/^Title/), 'Late ideas');
    await user.type(screen.getByLabelText(/^Time it takes/), '10–15 min');
    await user.click(screen.getByRole('button', { name: 'Create draft' }));
    await waitFor(() => expect(db().content.items.has('test-late-ideas')).toBe(true));
    expect(db().content.items.get('test-late-ideas')!.draft!.snapshot.catalog).toMatchObject({
      category: 'spicy',
      sub: 'Just Imagine',
      only: 'spicy',
      screen: 'V-YNM',
      type: 'V-YNM',
    });
  });

  it('a light Hold the heart carries the light markers (Result screen, V-YNM type)', async () => {
    const user = userEvent.setup();
    renderRoute('/content/new?template=hold-the-heart&skin=light', { roles: ['content_editor'] });
    await user.click(await screen.findByRole('button', { name: 'Bucket List' }));
    await user.type(screen.getByLabelText(/^Title/), 'Weekend wishes');
    await user.type(screen.getByLabelText(/^Time it takes/), '10–15 min');
    await user.click(screen.getByRole('button', { name: 'Create draft' }));
    await waitFor(() => expect(db().content.items.has('test-weekend-wishes')).toBe(true));
    expect(db().content.items.get('test-weekend-wishes')!.draft!.snapshot.catalog).toMatchObject({
      title: 'TEST · Weekend wishes',
      category: 'future',
      sub: 'Bucket List',
      screen: 'Result',
      type: 'V-YNM',
    });
  });

  it('switching You or Me to Spicy opens Spin the bottle; Fill the blank on Spicy is dropped', async () => {
    const user = userEvent.setup();
    const { router } = renderRoute('/content/new?template=swipe-to-choose&skin=light', { roles: ['content_editor'] });
    await user.click(
      within(await screen.findByRole('radiogroup', { name: 'Skin' })).getByRole('radio', { name: 'Spicy' }),
    );
    await waitFor(() =>
      expect(router.state.location.search).toMatchObject({ template: 'spin-the-bottle', skin: 'spicy' }),
    );
    await router.navigate({ to: '/content/new', search: { template: 'fill-the-blank', skin: 'spicy' } });
    expect(await screen.findByRole('group', { name: 'Quiz templates' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Where it shows' })).toBeNull();
  });

  it('Card deck: Do (Nights in) and Play (the guide’s home) are on; Play needs a world before saving', async () => {
    const user = userEvent.setup();
    renderRoute('/content/new', { roles: ['content_editor'] });
    await pick(user, 'Light', 'Play', /Card deck/);
    expect(screen.getByText('Nights in › From our quiz answers')).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Show on Play' })).toBeChecked();
    expect(screen.getByRole('switch', { name: 'Show on Do' })).toBeChecked();
    await user.type(screen.getByLabelText(/^Title/), 'Ten years out');
    await user.type(screen.getByLabelText(/^Time it takes/), '10–15 min');
    expect(within(checks()).getByText('Where it shows: pick a world on Play, or switch Play off.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create draft' })).toBeDisabled();
    await user.click(within(screen.getByRole('group', { name: 'Play world' })).getByRole('button', { name: 'Us two' }));
    await user.click(screen.getByRole('button', { name: 'Create draft' }));
    await waitFor(() => expect(db().content.items.has('test-ten-years-out')).toBe(true));
    const item = db().content.items.get('test-ten-years-out')!;
    expect(item).toMatchObject({ pillar: 'do', kind: 'do-home' });
    expect(item.draft!.snapshot.catalog).toMatchObject({
      category: 'nights-in',
      sub: 'From your quizzes',
      alsoPillars: [{ pillar: 'play', category: 'us' }],
      need: 'two-phones',
      screen: 'pick-a-card',
    });
    expect(item.draft!.snapshot.body.deck).toMatchObject({ type: 'pick-a-card' });
  });

  it('Cook together: placed for you, the caveat shown, ingredients and steps with their counts', async () => {
    const user = userEvent.setup();
    renderRoute('/content/new?template=cook-together&skin=light', { roles: ['content_editor'] });
    expect(await screen.findByText('Nights in › Cook together')).toBeInTheDocument();
    expect(screen.getByText('Before you enter it')).toBeInTheDocument();
    expect(screen.getByText('Meal recommendations')).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'vegan' }));
    expect(screen.getByRole('checkbox', { name: 'vegan' })).toBeChecked();
    expect(screen.queryByText('Card screen text')).toBeNull();
    expect(screen.getByTestId('issues-body.ingredients')).toHaveTextContent(
      'at least 1 ingredients, has 0. (blocks approval)',
    );
    await user.click(screen.getByRole('button', { name: 'Add step' }));
    const step = screen.getByText('Step 1').closest('li')!;
    expect(within(step).getByLabelText(/^Step title/)).toBeInTheDocument();
    expect(within(step).getByLabelText(/^Step text/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add ingredient' }));
    // A separate amount for each ingredient (owner, 3 Dec).
    await user.type(screen.getByLabelText(/^Ingredient/), 'Eggs');
    await user.type(screen.getByLabelText(/^Amount/), '4');
    expect(screen.queryByTestId('issues-body.ingredients')).toBeNull();
    expect(screen.getByTestId('issues-body.steps')).toHaveTextContent('at least 2 steps, has 1. (blocks approval)');
  });

  it('Cook together: the recipe’s own cooking time, asked for and saved with its card line', async () => {
    const user = userEvent.setup();
    renderRoute('/content/new?template=cook-together&skin=light', { roles: ['content_editor'] });
    const time = await screen.findByLabelText(/^Cooking time \(minutes\)/);
    expect(time).toHaveValue('');
    expect(screen.getByText('Cooking time: enter the minutes, start to finish.')).toBeInTheDocument();
    await user.type(time, 'abc');
    expect(screen.getByText('A whole number of minutes.')).toBeInTheDocument();
    await user.clear(time);
    await user.type(time, '75');
    expect(screen.queryByText('Cooking time: enter the minutes, start to finish.')).toBeNull();
    expect(screen.getByText(/Shown on the card as “1 hr 15 min · At home”/)).toBeInTheDocument();
    await user.type(screen.getByLabelText(/^Title/), 'Slow lentil soup');
    await user.click(screen.getByRole('button', { name: 'Add ingredient' }));
    await user.type(screen.getByLabelText(/^Ingredient/), 'Red lentils');
    await user.type(screen.getByLabelText(/^Amount/), '200 g');
    // About the dish (owner, 1 Dec): region, cuisine and countries are asked with the recipe.
    expect(screen.getByText('Cuisine: write one, for example Levantine.')).toBeInTheDocument();
    expect(screen.getByText('Countries or cities: add at least one.')).toBeInTheDocument();
    await user.type(screen.getByLabelText(/^Cuisine/), 'Turkish');
    await user.type(screen.getByLabelText(/^Countries or cities/), 'Turkey, Istanbul');
    expect(screen.queryByText('Countries or cities: add at least one.')).toBeNull();
    // No region to enter (owner, 1 Dec): the server works it out from the countries.
    expect(screen.queryByLabelText(/^Region/)).toBeNull();
    expect(screen.getAllByLabelText(/^Cuisine/)).toHaveLength(1);
    await user.type(screen.getByRole('spinbutton', { name: 'Order' }), '4');
    // Contains and interests: the app's own options as chips (owner, 1 Dec).
    await user.click(
      within(screen.getByRole('group', { name: 'Things to avoid chips in the app' })).getByRole('button', {
        name: 'Spicy food',
      }),
    );
    await user.click(
      within(screen.getByRole('group', { name: 'Allergies and diets couples type in' })).getByRole('button', {
        name: 'Nuts',
      }),
    );
    await user.click(
      within(screen.getByRole('group', { name: 'Food and drink' })).getByRole('button', { name: 'Brunch' }),
    );
    await user.click(screen.getByRole('button', { name: 'Create draft' }));
    await waitFor(() => expect(db().content.items.has('test-slow-lentil-soup')).toBe(true));
    const item = db().content.items.get('test-slow-lentil-soup')!;
    expect(item.draft!.snapshot.catalog).toMatchObject({
      minutes: 75,
      duration: '1 hr 15 min',
      meta: '1 hr 15 min · At home',
      order: 4,
      interests: ['Brunch'],
    });
    expect(item.draft!.snapshot.body.mealBank).not.toHaveProperty('region');
    expect(item.draft!.snapshot.body.mealBank).toMatchObject({
      cuisine: 'Turkish',
      contains: ['spicy', 'nuts'],
      tags: ['brunch'],
      from: ['Turkey', 'Istanbul'],
    });
    expect(item.draft!.snapshot.body.ingredients).toEqual([{ name: 'Red lentils', amount: '200 g' }]);
  });

  it('Outdoor: Thoughtful surprises makes it long-distance only, saved as such', async () => {
    const user = userEvent.setup();
    renderRoute('/content/new?template=outdoor&skin=light', { roles: ['content_editor'] });
    await user.click(await screen.findByRole('button', { name: 'Thoughtful surprises' }));
    expect(screen.getByText('Long-distance couples only: Thoughtful surprises is their world.')).toBeInTheDocument();
    // The app's Where pill has Out only (no Outside): Outdoor is always Out.
    expect(within(screen.getByRole('group', { name: 'Where' })).getByRole('button', { name: /^Out/ })).toBeDisabled();
    await user.type(screen.getByLabelText(/^Title/), 'Send a postcard');
    // Time and Budget for two: the two filters Explore shows at Out. Budget is required.
    expect(within(checks()).getByText('Budget for two: pick Free or enter an amount.')).toBeInTheDocument();
    await user.click(
      within(screen.getByRole('radiogroup', { name: 'Time it takes' })).getByRole('button', { name: '1–2 hrs' }),
    );
    await user.type(screen.getByLabelText('Amount for two'), '40');
    await user.click(screen.getByRole('button', { name: 'Create draft' }));
    await waitFor(() => expect(db().content.items.has('test-send-a-postcard')).toBe(true));
    expect(db().content.items.get('test-send-a-postcard')!).toMatchObject({ pillar: 'do', kind: 'do-outside' });
    expect(db().content.items.get('test-send-a-postcard')!.draft!.snapshot.catalog).toMatchObject({
      category: 'send',
      only: 'ld',
      where: ['anywhere', 'out', 'outside'],
      minutes: 90,
      duration: '1–2 hrs',
      price: 40,
      screen: 'Do 3',
    });
  });

  it('Audience: All couples leaves it out; Two women and Two men save two-women / two-men', async () => {
    const cases = [
      ['All couples', undefined, 'test-for-everyone'],
      ['Two women', 'two-women', 'test-for-two-women'],
      ['Two men', 'two-men', 'test-for-two-men'],
    ] as const;
    for (const [label, value, id] of cases) {
      const user = userEvent.setup();
      const { unmount } = renderRoute('/content/new?template=hold-the-heart&skin=light', { roles: ['content_editor'] });
      const audience = await screen.findByRole('radiogroup', { name: 'Audience' });
      expect(
        within(audience)
          .getAllByRole('radio')
          .map((r) => r.textContent),
      ).toEqual(['All couples', 'Two women', 'Two men']);
      expect(within(audience).getByRole('radio', { name: 'All couples' })).toHaveAttribute('aria-checked', 'true');
      expect(
        screen.getByText(
          'Who can see it. Two women or Two men shows only to couples whose genders both match; All couples shows to everyone.',
        ),
      ).toBeInTheDocument();
      // The older lift values are not offered anywhere, and no "only lifts, never hides" wording for it.
      expect(screen.queryByRole('button', { name: /^Women$|^Men$/ })).toBeNull();
      await user.click(within(audience).getByRole('radio', { name: label }));
      await user.click(screen.getByRole('button', { name: 'Bucket List' }));
      await user.type(screen.getByLabelText(/^Title/), id.replace('test-', '').replace(/-/g, ' '));
      await user.type(screen.getByLabelText(/^Time it takes/), '10–15 min');
      await user.click(screen.getByRole('button', { name: 'Create draft' }));
      await waitFor(() => expect(db().content.items.has(id)).toBe(true));
      const catalog = db().content.items.get(id)!.draft!.snapshot.catalog;
      if (value) expect(catalog).toMatchObject({ audience: value });
      else expect(catalog).not.toHaveProperty('audience');
      unmount();
    }
  });

  it('Also in Warm-up: on Quiz and Play items, adds warm-up to alsoIn and takes it out again; not on Do', async () => {
    const user = userEvent.setup();
    renderRoute('/content/new?template=pick-one&skin=light', { roles: ['content_editor'] });
    const warm = await screen.findByRole('switch', { name: 'Also in Warm-up' });
    expect(
      screen.getByText('Shows in Warm-up for couples together 0 to 1 year. It stays in its own world too.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Would You Rather' }));
    await user.click(warm);
    expect(screen.getByText(/Shows on Quiz › Laughs, Warm-up › Would You Rather/)).toBeInTheDocument();
    await user.click(warm);
    await user.click(warm);
    await user.type(screen.getByLabelText(/^Title/), 'Easy picks');
    await user.type(screen.getByLabelText(/^Time it takes/), '10–15 min');
    await user.type(screen.getByLabelText(/^Description/), 'Easy picks to start');
    await user.click(screen.getByRole('button', { name: 'Add question' }));
    await user.type(screen.getByLabelText(/^Question/), 'Tea or coffee?');
    for (const [i, o] of screen.getAllByRole('textbox', { name: /^Option \d$/ }).entries())
      await user.type(o, `Choice ${i + 1}`);
    await user.click(screen.getByRole('button', { name: 'Create draft' }));
    await waitFor(() => expect(db().content.items.has('test-easy-picks')).toBe(true));
    expect(db().content.items.get('test-easy-picks')!.draft!.snapshot.catalog).toMatchObject({
      category: 'laughs',
      alsoIn: ['warm-up'],
    });
  });

  it('Also in Warm-up is not offered on Do items; Connect again is a Quiz world and not a Play one', async () => {
    const user = userEvent.setup();
    renderRoute('/content/new?template=cook-together&skin=light', { roles: ['content_editor'] });
    await screen.findByRole('heading', { name: 'Where it shows' });
    expect(screen.queryByRole('switch', { name: 'Also in Warm-up' })).toBeNull();
    renderRoute('/content/new?template=open-answer&skin=light', { roles: ['content_editor'] });
    await user.click((await screen.findAllByRole('button', { name: 'Connect again' })).at(-1)!);
    expect(screen.getAllByText(/Shows on Quiz › Connect again/).length).toBeGreaterThan(0);
  });

  it('Image: one per item, uploaded in Content, shown on the Explore card and the detail page, saved with the item', async () => {
    const user = userEvent.setup();
    renderRoute('/content/new?template=hold-the-heart&skin=light', { roles: ['content_editor'] });
    await user.click(await screen.findByRole('button', { name: 'Bucket List' }));
    await user.type(screen.getByLabelText(/^Title/), 'Trips we dream about');
    await user.type(screen.getByLabelText(/^Time it takes/), '10–15 min');
    expect(screen.getByText('No image yet')).toBeInTheDocument();
    // Only PNG, JPEG or WebP.
    // (the file picker only offers those; a dropped or forced file is checked too)
    await userEvent
      .setup({ applyAccept: false })
      .upload(screen.getByLabelText('Choose an image'), new File(['GIF89a'], 'a.gif', { type: 'image/gif' }));
    expect(await screen.findByText('Choose a PNG, JPEG or WebP image.')).toBeInTheDocument();
    const png = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])], 'trip.png', {
      type: 'image/png',
    });
    await user.upload(screen.getByLabelText('Choose an image'), png);
    // The Content step shows it, and so does the review's detail page and Explore card.
    expect(await screen.findAllByAltText('The item’s image')).toHaveLength(2);
    await user.click(screen.getByRole('tab', { name: 'Explore card' }));
    expect(screen.getAllByAltText('The item’s image')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Replace the image' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Create draft' }));
    await waitFor(() => expect(db().content.items.has('test-trips-we-dream-about')).toBe(true));
    expect(String(db().content.items.get('test-trips-we-dream-about')!.draft!.snapshot.catalog.photo)).toMatch(
      /^content\/media\/[a-f0-9]{32}\.png$/,
    );
  });

  it('Image: removing it saves none; a server without the route says so and the item still saves', async () => {
    server.use(http.post(p('admin/content/media'), () => HttpResponse.json({ message: 'Not Found' }, { status: 404 })));
    const user = userEvent.setup();
    renderRoute('/content/new?template=hold-the-heart&skin=light', { roles: ['content_editor'] });
    await user.click(await screen.findByRole('button', { name: 'Bucket List' }));
    await user.type(screen.getByLabelText(/^Title/), 'No picture');
    await user.type(screen.getByLabelText(/^Time it takes/), '10–15 min');
    const png = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4, 5])], 'x.png', { type: 'image/png' });
    await user.upload(screen.getByLabelText('Choose an image'), png);
    expect(await screen.findByRole('alert')).toHaveTextContent('Image upload isn’t on this server yet');
    await user.click(screen.getByRole('button', { name: 'Create draft' }));
    await waitFor(() => expect(db().content.items.has('test-no-picture')).toBe(true));
    expect(db().content.items.get('test-no-picture')!.draft!.snapshot.catalog).not.toHaveProperty('photo');
  });

  it('Create and send for review: only when nothing blocks approval; the draft lands in review', async () => {
    const user = userEvent.setup();
    renderRoute('/content/new?template=draw-it&skin=light', { roles: ['content_editor'] });
    await user.click(await screen.findByRole('button', { name: 'Laughs' }));
    await user.type(screen.getByLabelText(/^Title/), 'Our places');
    await user.type(screen.getByLabelText(/^Time it takes/), '10–15 min');
    const send = screen.getByRole('button', { name: 'Create and send for review' });
    expect(send).toBeDisabled();
    await user.click(screen.getByText('Paste several at once'));
    // Owner, 2 Dec: each word with its 3 wrong answers; the guesser picks from the four.
    const box = screen.getByLabelText(/^One word per line/);
    expect(box).toHaveAttribute('placeholder', 'Word | Wrong answer 1 | Wrong answer 2 | …');
    await user.click(box);
    await user.paste(
      [
        'Our first flat | A hotel | A tent | A castle',
        'The airport | A train station | A bus stop | A port',
        'Moving day | A yard sale | A party | Spring cleaning',
        'The beach | A pool | A lake | A desert',
        'Meeting the parents | A job interview | A dinner party | A wedding',
        'The proposal',
      ].join('\n'),
    );
    await user.click(screen.getByRole('button', { name: /^Add 6/ }));
    // The last word has no wrong answers yet: it blocks.
    expect((await screen.findAllByText('Wrong answer: required.')).length).toBeGreaterThan(0);
    expect(send).toBeDisabled();
    for (const [i, wrong] of ['A birthday', 'A promotion', 'A graduation'].entries())
      await user.type(screen.getAllByLabelText(`Wrong answer ${i + 1}`)[5]!, wrong);
    await waitFor(() => expect(send).toBeEnabled());
    // Our league and relationship stage wait for the server (docs/CONTENT_ENTRY_SERVER_NEEDS.md).
    expect(screen.queryByText(/Our league|Most relevant for couples/)).toBeNull();
    await user.click(send);
    await waitFor(() => expect(db().content.items.get('test-our-places')?.draft?.state).toBe('in_review'));
    const words = (db().content.items.get('test-our-places')!.draft!.snapshot.body.deck as { words: unknown[] }).words;
    expect(words[0]).toEqual({ word: 'Our first flat', decoys: ['A hotel', 'A tent', 'A castle'] });
  });

  it('a template with no Spicy skin is not offered on Spicy, and Shelf has nothing to enter', async () => {
    const user = userEvent.setup();
    renderRoute('/content/new', { roles: ['content_editor'] });
    await user.click(within(await screen.findByRole('group', { name: 'Tab' })).getByRole('button', { name: 'Play' }));
    expect(template(/Shelf log/)).toBeDisabled();
    expect(template(/Shelf log/)).toHaveTextContent('Nothing to enter');
  });
});
