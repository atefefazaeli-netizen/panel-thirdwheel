// Spicy look for Pick a Card, Act It Out and Slots (owner, 3 Dec, app f87def33): the Spicy option is
// offered on these three games and stored like a Spicy quiz (only: 'spicy'). Only the look changes:
// the fields, limits and modes are the light game's. Made-up content.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { createItem } from '@/mocks/content-domain';
import { db } from '@/mocks/db';
import { renderRoute } from '@/test/utils';

type User = ReturnType<typeof userEvent.setup>;

async function pickSpicy(user: User, tab: 'Play' | 'Do', name: RegExp) {
  await user.click(
    within(await screen.findByRole('radiogroup', { name: 'Skin' })).getByRole('radio', { name: 'Spicy' }),
  );
  await user.click(within(screen.getByRole('group', { name: 'Tab' })).getByRole('button', { name: tab }));
  await user.click(within(screen.getByRole('group', { name: `${tab} templates` })).getByRole('button', { name }));
  await screen.findByRole('heading', { name: 'Where it shows' });
}
const snapshotOf = (id: string) => db().content.items.get(id)!.draft!.snapshot;

describe('Spicy games (owner, 3 Dec)', () => {
  it('a Spicy Pick a Card: in the Spicy world on Play, adults with Spicy on, the same rounds as the light game', async () => {
    const user = userEvent.setup();
    renderRoute('/content/new', { roles: ['content_editor'] });
    await pickSpicy(user, 'Play', /Card deck/);
    const ways = screen.getByRole('radiogroup', { name: 'Way to play' });
    expect(within(ways).getByRole('radio', { name: 'Pick a Card' })).toHaveAttribute('aria-checked', 'true');
    expect(within(ways).getByRole('radio', { name: 'Act It Out' })).toBeInTheDocument();
    expect(screen.getAllByLabelText(/^Card tag/)).toHaveLength(15);
    expect(screen.getByText('Adults with Spicy on. Never in Family mode, Out or notifications.')).toBeInTheDocument();
    await user.type(screen.getByLabelText(/^Title/), 'After dark cards');
    await user.type(screen.getByLabelText(/^Time it takes/), '20–30 min');
    await user.click(screen.getByRole('button', { name: 'Create draft' }));
    await waitFor(() => expect(db().content.items.has('test-after-dark-cards')).toBe(true));
    const s = snapshotOf('test-after-dark-cards');
    expect(s.catalog).toMatchObject({
      category: 'nights-in',
      only: 'spicy',
      alsoPillars: [{ pillar: 'play', category: 'spicy' }],
      screen: 'pick-a-card',
    });
    // The Spicy look is the flag, not a light game in the Spicy world.
    expect(s.catalog.skin).toBeUndefined();
    expect(s.body.deck).toMatchObject({ type: 'pick-a-card', perRound: 3 });
  });

  it('a Spicy Act It Out keeps its words and seconds per turn', async () => {
    const user = userEvent.setup();
    const { router } = renderRoute('/content/new', { roles: ['content_editor'] });
    await pickSpicy(user, 'Play', /Card deck/);
    await user.click(
      within(screen.getByRole('radiogroup', { name: 'Way to play' })).getByRole('radio', { name: 'Act It Out' }),
    );
    await waitFor(() => expect(router.state.location.search).toMatchObject({ skin: 'spicy', template: 'act-it-out' }));
    await screen.findByRole('heading', { name: 'Where it shows' });
    expect(screen.getByLabelText(/^Seconds per turn/)).toHaveValue(45);
    await user.type(screen.getByLabelText(/^Title/), 'Act it slowly');
    await user.type(screen.getByLabelText(/^Time it takes/), '10–15 min');
    await user.click(screen.getByRole('button', { name: 'Create draft' }));
    await waitFor(() => expect(db().content.items.has('test-act-it-slowly')).toBe(true));
    const s = snapshotOf('test-act-it-slowly');
    expect(s.catalog).toMatchObject({ only: 'spicy', alsoPillars: [{ pillar: 'play', category: 'spicy' }] });
    expect(s.body.deck).toMatchObject({ type: 'act-it-out', seconds: 45 });
  });

  it('a Spicy Slots from the Do tab: Play › Spicy is on to start; Play can go off (Do only) and back on in the Spicy world', async () => {
    const user = userEvent.setup();
    renderRoute('/content/new', { roles: ['content_editor'] });
    await pickSpicy(user, 'Do', /Slots/);
    const play = screen.getByRole('switch', { name: 'Show on Play' });
    expect(play).toBeChecked();
    await user.click(play);
    // Owner, 6 Dec: Play and Do separately, at least one. Do alone is fine.
    expect(screen.getByRole('list', { name: 'Checks' })).not.toHaveTextContent('Where it shows');
    await user.click(play);
    expect(
      within(await screen.findByRole('group', { name: 'Play world' })).getByRole('button', { name: 'Spicy' }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('list', { name: 'Checks' })).not.toHaveTextContent('Where it shows');
    await user.type(screen.getByLabelText(/^Title/), 'Spicy reels');
    await user.type(screen.getByLabelText(/^Time it takes/), '5–10 min');
    await user.click(screen.getByRole('button', { name: 'Create draft' }));
    await waitFor(() => expect(db().content.items.has('test-spicy-reels')).toBe(true));
    expect(snapshotOf('test-spicy-reels').catalog).toMatchObject({
      only: 'spicy',
      alsoPillars: [{ pillar: 'play', category: 'spicy' }],
      screen: 'date-slots',
    });
  });

  it('games without a Spicy look are still Normal only', async () => {
    const user = userEvent.setup();
    renderRoute('/content/new', { roles: ['content_editor'] });
    await user.click(
      within(await screen.findByRole('radiogroup', { name: 'Skin' })).getByRole('radio', { name: 'Spicy' }),
    );
    await user.click(within(screen.getByRole('group', { name: 'Tab' })).getByRole('button', { name: 'Play' }));
    const play = screen.getByRole('group', { name: 'Play templates' });
    for (const name of [/Scratch/, /Spin wheel/, /Timer challenge/, /Draw & guess/, /Rock paper scissors/])
      expect(within(play).queryByRole('button', { name })).toBeNull();
  });

  describe('Look on the template itself: Normal or Spicy (owner, 3 Dec)', () => {
    const look = () => screen.getByRole('radiogroup', { name: 'Look' });
    async function pickNormal(user: User, tab: 'Play' | 'Do', name: RegExp) {
      await user.click(
        within(await screen.findByRole('radiogroup', { name: 'Skin' })).getByRole('radio', { name: 'Normal' }),
      );
      await user.click(within(screen.getByRole('group', { name: 'Tab' })).getByRole('button', { name: tab }));
      await user.click(within(screen.getByRole('group', { name: `${tab} templates` })).getByRole('button', { name }));
      await screen.findByRole('heading', { name: 'Where it shows' });
    }

    it('Slots: picked as Normal, switched to Spicy on the template; the Spicy world is set for you', async () => {
      const user = userEvent.setup();
      const { router } = renderRoute('/content/new', { roles: ['content_editor'] });
      await pickNormal(user, 'Do', /Slots/);
      expect(within(look()).getByRole('radio', { name: 'Normal' })).toHaveAttribute('aria-checked', 'true');
      await user.click(within(look()).getByRole('radio', { name: 'Spicy' }));
      await waitFor(() =>
        expect(router.state.location.search).toMatchObject({ skin: 'spicy', template: 'date-slots' }),
      );
      expect(within(look()).getByRole('radio', { name: 'Spicy' })).toHaveAttribute('aria-checked', 'true');
      expect(await screen.findByRole('switch', { name: 'Show on Play' })).toBeChecked();
      await user.click(within(look()).getByRole('radio', { name: 'Normal' }));
      await waitFor(() =>
        expect(router.state.location.search).toMatchObject({ skin: 'light', template: 'date-slots' }),
      );
    });

    it('Pick a Card keeps its way to play when the look changes', async () => {
      const user = userEvent.setup();
      const { router } = renderRoute('/content/new', { roles: ['content_editor'] });
      await pickNormal(user, 'Play', /Card deck/);
      await user.click(
        within(screen.getByRole('radiogroup', { name: 'Way to play' })).getByRole('radio', { name: 'Act It Out' }),
      );
      await user.click(within(look()).getByRole('radio', { name: 'Spicy' }));
      await waitFor(() =>
        expect(router.state.location.search).toMatchObject({ skin: 'spicy', template: 'act-it-out' }),
      );
    });

    it('a template with one look shows no Look choice', async () => {
      const user = userEvent.setup();
      renderRoute('/content/new', { roles: ['content_editor'] });
      await pickNormal(user, 'Play', /Scratch/);
      expect(screen.queryByRole('radiogroup', { name: 'Look' })).toBeNull();
    });
  });

  describe('the Skin control on an existing game', () => {
    const rounds = Array.from({ length: 3 }, () => ({ cards: Array(3).fill({ tag: 'T', text: 'Q' }) }));
    const seed = (id: string, catalog: Record<string, unknown>) => {
      const t = createItem(
        {
          id,
          pillar: 'do',
          kind: 'do-home',
          snapshot: {
            catalog: {
              title: 'Cards',
              category: 'nights-in',
              sub: 'From your quizzes',
              where: ['home'],
              minutes: 20,
              duration: '15–20 min',
              meta: '3 rounds · 15–20 min',
              screen: 'pick-a-card',
              ...catalog,
            },
            body: { deck: { type: 'pick-a-card', perRound: 3, rounds } },
          },
        },
        { id: 'staff:1', email: null, permissions: [] },
        new Date().toISOString(),
      );
      db().content.items.set(t.item.id, t.item);
    };

    it('a light game in the Spicy world reads Normal, and Spicy turns on the Spicy look (skin: light goes)', async () => {
      seed('late-cards', { only: 'spicy', skin: 'light', alsoPillars: [{ pillar: 'play', category: 'spicy' }] });
      const user = userEvent.setup();
      renderRoute('/content/late-cards?tab=content', { roles: ['content_editor'] });
      const skin = await screen.findByRole('group', { name: 'Skin' });
      expect(within(skin).getByRole('button', { name: 'Normal' })).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByText('Normal look, in the Spicy world (adults with Spicy on)')).toBeInTheDocument();
      await user.click(within(skin).getByRole('button', { name: 'Spicy' }));
      expect(screen.getByText('Spicy look, in the Spicy world (adults with Spicy on)')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Save draft' }));
      await waitFor(() => expect(snapshotOf('late-cards').catalog.skin).toBeUndefined());
      expect(snapshotOf('late-cards').catalog).toMatchObject({ only: 'spicy' });
    });

    it('a light game outside the Spicy world can’t turn Spicy from here', async () => {
      seed('day-cards', { alsoPillars: [{ pillar: 'play', category: 'laughs' }] });
      renderRoute('/content/day-cards?tab=content', { roles: ['content_editor'] });
      const skin = await screen.findByRole('group', { name: 'Skin' });
      expect(within(skin).getByRole('button', { name: 'Spicy' })).toBeDisabled();
      expect(
        screen.getByText('To make it Spicy, put it in the Spicy world on Play first (Catalog tab).'),
      ).toBeInTheDocument();
    });
  });
});
