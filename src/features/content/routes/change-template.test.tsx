// Change template (REA-G03, 2 Dec): a never-published item entered on the wrong template moves to
// another template of its kind, keeping its id, code and catalog. Made-up content, not Batch 1.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { describe, expect, it, vi } from 'vitest';
import { createItem } from '@/mocks/content-domain';
import { db } from '@/mocks/db';
import { renderRoute } from '@/test/utils';

const seed = (patch: Record<string, unknown> = {}) => {
  const t = createItem(
    {
      id: 'chores-game',
      code: 'TST-G03',
      pillar: 'do',
      kind: 'do-home',
      snapshot: {
        catalog: { title: 'Chore game', category: 'real-life', where: ['home'], screen: 'pick-a-card', photo: 'x.png' },
        body: {
          intro: 'Act out the jobs nobody loves.',
          deck: { type: 'pick-a-card', perRound: 3, rounds: [{ cards: [{ tag: 'A', text: 'One' }] }] },
        },
      },
    },
    { id: 'staff:1', email: null, permissions: [] },
    new Date().toISOString(),
  );
  db().content.items.set(t.item.id, { ...t.item, ...patch });
  return t.item;
};

describe('Change template on a never-published item', () => {
  it('moves a Pick a Card draft to Act It Out, keeping the id, code, title, picture and description', async () => {
    seed();
    // The test page has no toast area, so the message is read from the call.
    const ok = vi.spyOn(toast, 'success');
    const user = userEvent.setup();
    renderRoute('/content/chores-game?tab=content', { roles: ['content_editor'] });
    await user.click(await screen.findByRole('button', { name: 'Change template' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Change template' });
    const to = within(dialog).getByLabelText('New template');
    // Only games of the same kind: no quizzes, no Cook together or Outdoor.
    const names = within(to)
      .getAllByRole('option')
      .map((o) => o.textContent);
    expect(names).toContain('Card deck · Act It Out deck');
    expect(names).not.toContain('Card deck (Pick a Card)');
    expect(names).not.toContain('Cook together');
    expect(names.some((n) => n?.startsWith('Quiz'))).toBe(false);
    await user.selectOptions(to, 'act-it-out');
    await user.click(within(dialog).getByRole('button', { name: 'Change to Card deck · Act It Out deck' }));

    await waitFor(() =>
      expect((db().content.items.get('chores-game')!.draft!.snapshot.body.deck as { type: string }).type).toBe(
        'act-it-out',
      ),
    );
    const item = db().content.items.get('chores-game')!;
    expect(item.code).toBe('TST-G03');
    expect(item.draft!.snapshot.catalog).toMatchObject({ title: 'Chore game', photo: 'x.png', screen: 'act-it-out' });
    expect(item.draft!.snapshot.body).toEqual({
      intro: 'Act out the jobs nobody loves.',
      deck: { type: 'act-it-out', prompts: [], seconds: 45 },
    });
    expect(ok).toHaveBeenCalledWith('Template changed to Card deck · Act It Out deck');
    // The form is now Act It Out's, and the switch is still offered (the item is still unpublished).
    expect(await screen.findByText('Card deck · Act It Out deck', { selector: 'span' })).toBeInTheDocument();
    ok.mockRestore();
  });

  it('is not offered once the item has been published', async () => {
    const item = seed();
    db().content.items.set(item.id, { ...item, live: item.draft!.snapshot, liveVersion: 1 });
    renderRoute('/content/chores-game?tab=content', { roles: ['content_editor'] });
    await screen.findByRole('tab', { name: 'Content', selected: true });
    expect(screen.queryByRole('button', { name: 'Change template' })).not.toBeInTheDocument();
  });
});
