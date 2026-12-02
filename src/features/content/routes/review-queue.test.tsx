import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { db } from '@/mocks/db';
import { renderRoute } from '@/test/utils';

// The Figma drafts on app main (v2.14): the dice games were removed (D-1-05 roll-and-play), Spicy
// Dice and Draw It merged into their Play games.
const FIGMA = [
  'picking-your-battles',
  'you-or-me-family-duty',
  'you-or-me-extra-spicy',
  'spin-and-play',
  'date-slots',
  'scratch-and-do',
  'pick-a-card',
  'beat-the-clock',
  'rock-paper-scissors',
];
const filters = () => screen.findByRole('group', { name: 'Filter by source' });
const queue = () => screen.getByRole('list', { name: 'Drafts in review' });

describe('review queue: Figma drafts and content limits', () => {
  it('seeds the 9 Figma drafts in review and never live', () => {
    for (const id of FIGMA) {
      const item = db().content.items.get(id)!;
      expect(item, id).toMatchObject({ live: null, liveVersion: 0, draft: { state: 'in_review', by: 'figma' } });
      expect(item.provenance?.source).toBe('figma-board');
    }
    for (const gone of ['spicy-dice-do', 'draw-it', 'roll-and-play']) expect(db().content.items.has(gone)).toBe(false);
  });

  it('filters by source; rows and the pane show what blocks approval (from the server limits)', async () => {
    const user = userEvent.setup();
    const { router } = renderRoute('/review', { roles: ['content_reviewer'] });
    const group = await filters();
    const figma = await within(group).findByRole('button', { name: 'Figma board 9' });
    await user.click(figma);
    await waitFor(() => expect(router.state.location.search).toMatchObject({ source: 'figma-board' }));
    expect(within(queue()).getAllByRole('button')).toHaveLength(9);
    // Family Duty 4 statements, Extra Spicy 1, Scratch 3 dares, Pick a Card 2 rounds and its Act It Out
    // deck 2 words. Beat the Clock's one challenge is one round (owner, 2 Dec).
    expect(within(queue()).getAllByText(/blocks? approval/)).toHaveLength(4);

    await user.click(within(queue()).getByText('Pick a Card'));
    const panel = await screen.findByRole('region', { name: 'Content limits' });
    expect(panel).toHaveTextContent('Card deck (Pick a Card)');
    expect(panel).toHaveTextContent('2 limits block approval');
    expect(panel).toHaveTextContent('3 to 8 rounds, has 2. (blocks approval)');
    expect(screen.getByText('From the Figma board: needs clinical review')).toBeInTheDocument();
  });

  it('a clinician approves a draft that fits its template: live version 1, flags cleared', async () => {
    const user = userEvent.setup();
    renderRoute('/review?source=figma-board&id=date-slots', { roles: ['content_reviewer'] });
    expect(await screen.findByRole('region', { name: 'Content limits' })).toHaveTextContent('Fits the template');
    await user.click(await screen.findByRole('button', { name: 'Approve and publish' }));
    const dialog = await screen.findByRole('dialog', { name: 'Approve and publish' });
    await user.click(within(dialog).getByRole('button', { name: 'Approve and publish' }));
    await waitFor(() => expect(db().content.items.get('date-slots')!.liveVersion).toBe(1));
    expect(db().content.items.get('date-slots')!.provenance?.needsReview).toEqual([]);
    for (const id of FIGMA.filter((x) => x !== 'date-slots')) expect(db().content.items.get(id)!.live).toBeNull();
  });

  it('409 CONTENT_LIMIT on approve: the server message and every line, nothing goes live', async () => {
    const user = userEvent.setup();
    renderRoute('/review?id=pick-a-card', { roles: ['content_reviewer'] });
    await user.click(await screen.findByRole('button', { name: 'Approve and publish' }));
    const dialog = await screen.findByRole('dialog', { name: 'Approve and publish' });
    await user.click(within(dialog).getByRole('button', { name: 'Approve and publish' }));
    expect(await screen.findByText('Not approved: the draft breaks its template')).toBeInTheDocument();
    expect(
      screen.getByText('This draft breaks 2 content limits of its template. Fix them before it goes live.'),
    ).toBeInTheDocument();
    const lines = within(screen.getByRole('list', { name: 'What breaks the template' }));
    expect(lines.getByText('body.deck.rounds: 3 to 8 rounds, has 2.')).toBeInTheDocument();
    expect(lines.getByText('body.deck.decks[0].words: at least 6 Act It Out words, has 2.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open the Content tab' })).toHaveAttribute(
      'href',
      '/content/pick-a-card?tab=content',
    );
    expect(screen.queryByRole('dialog', { name: 'Approve and publish' })).toBeNull();
    expect(db().content.items.get('pick-a-card')!.live).toBeNull();
  });

  it('409 DECK_TOO_SHORT comes first for a board under 5 cards', async () => {
    const user = userEvent.setup();
    // Family Duty has 4 statements. (Beat the Clock has no deck minimum since 2 Dec: one round per challenge.)
    renderRoute('/review?id=you-or-me-family-duty', { roles: ['content_reviewer'] });
    await user.click(await screen.findByRole('button', { name: 'Approve and publish' }));
    const dialog = await screen.findByRole('dialog', { name: 'Approve and publish' });
    await user.click(within(dialog).getByRole('button', { name: 'Approve and publish' }));
    expect(await screen.findByText('Not approved: the deck is too short')).toBeInTheDocument();
    expect(screen.getByText('This deck has 4 cards. Add at least 5 before it goes live.')).toBeInTheDocument();
    expect(db().content.items.get('you-or-me-family-duty')!.draft?.state).toBe('in_review');
  });

  it('a clinician can send a draft back with a note', async () => {
    const user = userEvent.setup();
    renderRoute('/review?id=scratch-and-do', { roles: ['content_reviewer'] });
    await user.click(await screen.findByRole('button', { name: 'Request changes' }));
    const dialog = await screen.findByRole('dialog', { name: 'Request changes' });
    await user.type(within(dialog).getByRole('textbox'), 'Add five more dares before this ships.');
    await user.click(within(dialog).getByRole('button', { name: 'Send back' }));
    await waitFor(() => expect(db().content.items.get('scratch-and-do')!.draft!.state).toBe('changes_requested'));
  });

  it('a content editor cannot approve or send back', async () => {
    renderRoute('/review?id=spin-and-play', { roles: ['content_editor'] });
    expect(await screen.findByRole('button', { name: 'Approve and publish' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Request changes' })).toBeDisabled();
  });
});
