// Owner, 7 Dec: Slots reels carry their own labels, and each item can set how the three picks join
// into one line ({1} {2} {3} in the panel, {move} {where} {for} for the app). Made-up content.
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { createItem } from '@/mocks/content-domain';
import { db } from '@/mocks/db';
import { renderRoute } from '@/test/utils';
import { LIMITS_SPEC } from '@/mocks/content-domain';
import { checkLimits, type ContentLimitsSpec } from '../lib/limits';
import { sentenceProblem, sentenceToShown, sentenceToStored, slotsLine, SLOTS_DEFAULT } from '../lib/slots';

const reel = (label: string, words: string[]) => ({ label, words });

function seed(id: string, deck: Record<string, unknown> = {}) {
  const t = createItem(
    {
      id,
      pillar: 'do',
      kind: 'do-home',
      snapshot: {
        catalog: {
          title: 'Who what how long',
          category: 'nights-in',
          sub: 'From your quizzes',
          screen: 'date-slots',
          where: ['home'],
          minutes: 10,
          duration: '10 min',
          meta: '10 min · At home',
        },
        body: {
          deck: {
            type: 'date-slots',
            reels: [
              reel('WHO', ['You', 'Me', 'Both of us', 'The loser']),
              reel('WHAT', ['hums a song', 'does a dance', 'tells a joke', 'gives a toast']),
              reel('HOW LONG', ['10 seconds', '30 seconds', '1 minute', '2 minutes']),
            ],
            ...deck,
          },
        },
      },
    },
    { id: 'staff:1', email: null, permissions: [] },
    new Date().toISOString(),
  );
  db().content.items.set(t.item.id, t.item);
}
const deckOf = (id: string) => db().content.items.get(id)!.draft!.snapshot.body.deck as Record<string, unknown>;

describe('Slots result sentence: helpers', () => {
  it('shows {1} {2} {3}, stores the app’s tokens, and fills a line', () => {
    expect(sentenceToStored('{1} {2} for {3}')).toBe('{move} {where} for {for}');
    expect(sentenceToStored('{ 1 }, {2}, {3}!')).toBe('{move}, {where}, {for}!');
    expect(sentenceToShown(SLOTS_DEFAULT)).toBe('{1}, {2}, for {3}.');
    expect(slotsLine('{move} {where} for {for}', ['You', 'hum a song', '30 seconds'])).toBe(
      'You hum a song for 30 seconds',
    );
    expect(slotsLine('', ['Slow dance', 'in the kitchen', '2 minutes'])).toBe(
      'Slow dance, in the kitchen, for 2 minutes.',
    );
  });

  it('needs every reel once at least, nothing else in braces, one line', () => {
    expect(sentenceProblem('')).toBeNull();
    expect(sentenceProblem('{move} {where} for {for}')).toBeNull();
    expect(sentenceProblem('{for}: {move} {where}, {move} again')).toBeNull();
    expect(sentenceProblem('{move} {where}')).toBe("Result sentence: add {3}, so every reel's pick shows.");
    expect(sentenceProblem('{move} {where} {for} {p}')).toBe(
      'Result sentence: only {1}, {2} and {3} go in braces (not {p}).',
    );
    expect(sentenceProblem('{move} {where} {for')).toMatch(/only \{1\}, \{2\} and \{3\} go in braces/);
    expect(sentenceProblem('{move}\n{where} {for}')).toBe('Result sentence: one line.');
    expect(sentenceProblem(`{move} {where} {for} ${'x'.repeat(80)}`)).toBe('Result sentence: at most 80 characters.');
  });
});

describe('Slots result sentence: the server’s tokens rule (2026-12-07.1)', () => {
  it('checks the same as the server, word for word', () => {
    const spec = LIMITS_SPEC as unknown as ContentLimitsSpec;
    const check = (template: string) =>
      checkLimits(spec, 'do', 'date-slots', {
        body: {
          deck: {
            type: 'date-slots',
            template,
            reels: [
              reel('WHO', ['a', 'b', 'c', 'd']),
              reel('WHAT', ['a', 'b', 'c', 'd']),
              reel('LONG', ['a', 'b', 'c', 'd']),
            ],
          },
        },
      })
        .issues.filter((i) => i.field === 'body.deck.template')
        .map((i) => i.message);
    expect(check('{move} {where}')).toEqual(['Result sentence: use {move}, {where}, {for}; missing {for}.']);
    expect(check('{move}, {where}, for {for}, {p}.')).toEqual([
      'Result sentence: use {move}, {where}, {for}; not a slot: {p}.',
    ]);
    expect(check('{for}: {move} {where}, {move} again.')).toEqual([]);
  });
});

describe('Slots result sentence: the editor', () => {
  it('typed with {1} {2} {3}, shown with the reel labels and an example, saved as {move} {where} {for}', async () => {
    seed('slots-who');
    const user = userEvent.setup();
    renderRoute('/content/slots-who?tab=content', { roles: ['content_editor'] });
    const field = await screen.findByLabelText('Result sentence');
    expect(field).toHaveValue('');
    expect(field).toHaveAttribute('placeholder', '{1}, {2}, for {3}.');
    expect(screen.getByText(/\{1\} = WHO, \{2\} = WHAT, \{3\} = HOW LONG\./)).toBeInTheDocument();
    expect(screen.getByTestId('slots-example')).toHaveTextContent('Example: You, hums a song, for 10 seconds.');
    await user.click(field);
    await user.paste('{1} {2} for {3}');
    expect(field).toHaveValue('{1} {2} for {3}');
    expect(screen.getByTestId('slots-example')).toHaveTextContent('Example: You hums a song for 10 seconds');
    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(deckOf('slots-who').template).toBe('{move} {where} for {for}'));
    expect((deckOf('slots-who').reels as { label: string }[]).map((r) => r.label)).toEqual(['WHO', 'WHAT', 'HOW LONG']);
  });

  it('a sentence without {3} shows the problem and doesn’t save; clearing it leaves the app’s own', async () => {
    seed('slots-bad', { template: '{move} {where} for {for}' });
    const user = userEvent.setup();
    renderRoute('/content/slots-bad?tab=content', { roles: ['content_editor'] });
    const field = await screen.findByLabelText('Result sentence');
    expect(field).toHaveValue('{1} {2} for {3}');
    await user.clear(field);
    await user.paste('{1} and {2}');
    expect(await screen.findAllByText("Result sentence: add {3}, so every reel's pick shows.")).not.toHaveLength(0);
    // The server's limit (tokens rule, 2026-12-07.1) says the same in {move} {where} {for}: not shown twice.
    expect(screen.queryByText(/missing \{for\}|missing \{3\}/)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    await new Promise((r) => setTimeout(r, 50));
    expect(deckOf('slots-bad').template).toBe('{move} {where} for {for}');
    await user.clear(field);
    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(deckOf('slots-bad')).not.toHaveProperty('template'));
  });
});
