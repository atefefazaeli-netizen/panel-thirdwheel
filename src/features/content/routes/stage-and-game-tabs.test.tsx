// Owner, 6 Dec: "Who sees it: stage" (0 to 1 year, 1 to 5 years, 5+ years, any combination; all three
// or none = all couples), and games ticked on Play and Do separately, at least one. Made-up content.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { createItem } from '@/mocks/content-domain';
import { db } from '@/mocks/db';
import { renderRoute } from '@/test/utils';

type User = ReturnType<typeof userEvent.setup>;

async function pick(user: User, skin: 'Normal' | 'Spicy', tab: 'Quiz' | 'Play' | 'Do', name: RegExp) {
  await user.click(within(await screen.findByRole('radiogroup', { name: 'Skin' })).getByRole('radio', { name: skin }));
  await user.click(within(screen.getByRole('group', { name: 'Tab' })).getByRole('button', { name: tab }));
  await user.click(within(screen.getByRole('group', { name: `${tab} templates` })).getByRole('button', { name }));
  await screen.findByRole('heading', { name: 'Where it shows' });
}
const checks = () => screen.getByRole('list', { name: 'Checks' });
const stored = (id: string) => db().content.items.get(id)!;

describe('Games on Play, Do or both (owner, 6 Dec)', () => {
  it('a Card deck on Play only: Do switched off, stored on Play in its world', async () => {
    const user = userEvent.setup();
    renderRoute('/content/new', { roles: ['content_editor'] });
    await pick(user, 'Normal', 'Play', /Card deck/);
    await user.click(screen.getByRole('switch', { name: 'Show on Do' }));
    expect(screen.queryByText('Nights in › From our quiz answers')).toBeNull();
    await user.click(within(screen.getByRole('group', { name: 'Play world' })).getByRole('button', { name: 'Us two' }));
    await user.type(screen.getByLabelText(/^Title/), 'Play only cards');
    await user.type(screen.getByLabelText(/^Time it takes/), '10–15 min');
    expect(checks().parentElement).toHaveTextContent('Shows on Play › Us two.');
    await user.click(screen.getByRole('button', { name: 'Create draft' }));
    await waitFor(() => expect(db().content.items.has('test-play-only-cards')).toBe(true));
    const item = stored('test-play-only-cards');
    expect(item).toMatchObject({ pillar: 'play', kind: 'type-play' });
    expect(item.draft!.snapshot.catalog).toMatchObject({ category: 'us', screen: 'pick-a-card' });
    expect(item.draft!.snapshot.catalog).not.toHaveProperty('sub');
    expect(item.draft!.snapshot.catalog).not.toHaveProperty('alsoPillars');
    expect(item.draft!.snapshot.body.deck).toMatchObject({ type: 'pick-a-card' });
  });

  it('a Scratch on Do only (Play stays off) is stored as before; Play and Do both off can’t be saved', async () => {
    const user = userEvent.setup();
    renderRoute('/content/new', { roles: ['content_editor'] });
    await pick(user, 'Normal', 'Do', /Scratch/);
    expect(screen.getByRole('switch', { name: 'Show on Do' })).toBeChecked();
    expect(screen.getByRole('switch', { name: 'Show on Play' })).not.toBeChecked();
    await user.type(screen.getByLabelText(/^Title/), 'Do only scratch');
    await user.type(screen.getByLabelText(/^Time it takes/), '10 min');
    await user.click(screen.getByRole('switch', { name: 'Show on Do' }));
    expect(within(checks()).getByText('Where it shows: switch on Play, Do or both.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create draft' })).toBeDisabled();
    await user.click(screen.getByRole('switch', { name: 'Show on Do' }));
    expect(checks()).not.toHaveTextContent('Where it shows');
    await user.click(screen.getByRole('button', { name: 'Create draft' }));
    await waitFor(() => expect(db().content.items.has('test-do-only-scratch')).toBe(true));
    const item = stored('test-do-only-scratch');
    expect(item).toMatchObject({ pillar: 'do', kind: 'do-home' });
    expect(item.draft!.snapshot.catalog).toMatchObject({ category: 'nights-in', sub: 'From your quizzes' });
    expect(item.draft!.snapshot.catalog).not.toHaveProperty('alsoPillars');
  });

  it('a Spicy Slots on Play only sits in the Spicy world on Play, for adults with Spicy on', async () => {
    const user = userEvent.setup();
    renderRoute('/content/new', { roles: ['content_editor'] });
    await pick(user, 'Spicy', 'Do', /Slots/);
    await user.click(screen.getByRole('switch', { name: 'Show on Do' }));
    await user.type(screen.getByLabelText(/^Title/), 'Play only reels');
    await user.type(screen.getByLabelText(/^Time it takes/), '5–10 min');
    await user.click(screen.getByRole('button', { name: 'Create draft' }));
    await waitFor(() => expect(db().content.items.has('test-play-only-reels')).toBe(true));
    const item = stored('test-play-only-reels');
    expect(item).toMatchObject({ pillar: 'play', kind: 'type-play' });
    expect(item.draft!.snapshot.catalog).toMatchObject({ category: 'spicy', only: 'spicy', screen: 'date-slots' });
    expect(item.draft!.snapshot.catalog).not.toHaveProperty('alsoPillars');
  });

  it('quizzes, Cook together and Outdoor keep their own tab (no Play / Do switches)', async () => {
    const user = userEvent.setup();
    renderRoute('/content/new', { roles: ['content_editor'] });
    await pick(user, 'Normal', 'Quiz', /Pick one/);
    expect(screen.queryByRole('switch', { name: 'Show on Do' })).toBeNull();
    expect(screen.queryByRole('switch', { name: 'Show on Play' })).toBeNull();
  });
});

describe('Who sees it: stage (owner, 6 Dec)', () => {
  it('ticking 0 to 1 year and 1 to 5 years stores both; all three is every couple (no field)', async () => {
    const user = userEvent.setup();
    renderRoute('/content/new', { roles: ['content_editor'] });
    await pick(user, 'Normal', 'Do', /Scratch/);
    const stage = screen.getByRole('group', { name: 'Stage' });
    expect(within(stage).getByText(/^All couples\./)).toBeInTheDocument();
    await user.click(within(stage).getByRole('checkbox', { name: '0 to 1 year' }));
    await user.click(within(stage).getByRole('checkbox', { name: '1 to 5 years' }));
    expect(within(stage).getByText(/Only couples together 0 to 1 year or 1 to 5 years\./)).toBeInTheDocument();
    await user.type(screen.getByLabelText(/^Title/), 'Early years');
    await user.type(screen.getByLabelText(/^Time it takes/), '10 min');
    expect(checks().parentElement).toHaveTextContent('together 0 to 1 year or 1 to 5 years');
    await user.click(screen.getByRole('button', { name: 'Create draft' }));
    await waitFor(() => expect(db().content.items.has('test-early-years')).toBe(true));
    expect(stored('test-early-years').draft!.snapshot.catalog).toMatchObject({ stages: ['0-1', '1-5'] });
  });

  it('all three ticked saves no stages', async () => {
    const user = userEvent.setup();
    renderRoute('/content/new', { roles: ['content_editor'] });
    await pick(user, 'Normal', 'Do', /Scratch/);
    const stage = screen.getByRole('group', { name: 'Stage' });
    for (const name of ['0 to 1 year', '1 to 5 years', '5+ years'])
      await user.click(within(stage).getByRole('checkbox', { name }));
    expect(within(stage).getByText(/^All couples\./)).toBeInTheDocument();
    await user.type(screen.getByLabelText(/^Title/), 'Every stage');
    await user.type(screen.getByLabelText(/^Time it takes/), '10 min');
    await user.click(screen.getByRole('button', { name: 'Create draft' }));
    await waitFor(() => expect(db().content.items.has('test-every-stage')).toBe(true));
    expect(stored('test-every-stage').draft!.snapshot.catalog).not.toHaveProperty('stages');
  });

  it('an existing item: the Tags card ticks stages and saves them on the draft', async () => {
    const t = createItem(
      {
        id: 'five-years-on',
        pillar: 'do',
        kind: 'do-home',
        snapshot: {
          catalog: {
            title: 'Five years on',
            category: 'nights-in',
            screen: 'Do 1',
            where: ['home'],
            minutes: 45,
            duration: 'Under 1 hr',
            meta: 'Under 1 hr · At home',
          },
          body: { intro: 'A night in.', steps: [{ title: 'Start', body: 'Begin.' }] },
        },
      },
      { id: 'staff:1', email: null, permissions: [] },
      new Date().toISOString(),
    );
    db().content.items.set(t.item.id, t.item);
    const user = userEvent.setup();
    renderRoute('/content/five-years-on?tab=catalog', { roles: ['content_editor'] });
    const stage = await screen.findByRole('group', { name: 'Stage' });
    await user.click(within(stage).getByRole('checkbox', { name: '5+ years' }));
    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() =>
      expect(db().content.items.get('five-years-on')!.draft!.snapshot.catalog).toMatchObject({ stages: ['5+'] }),
    );
  });
});
