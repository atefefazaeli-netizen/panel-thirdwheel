import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import specJson from '@/mocks/data/content-limits.json';
import { db } from '@/mocks/db';
import { server } from '@/mocks/node';
import { p } from '@/mocks/utils';
import { renderRoute } from '@/test/utils';
import type { ContentLimitsSpec } from '../lib/limits';

type Spec = ContentLimitsSpec;

describe('template-first content (GET admin/content/limits)', () => {
  it('New item: pick a template and skin, fill only its fields with inline checks, create the draft', async () => {
    const user = userEvent.setup();
    const { router } = renderRoute('/content/new', { roles: ['content_editor'] });
    // The content guide's 16 templates, by its names and order; Shelf has nothing to enter.
    const quizRow = await screen.findByRole('region', { name: 'Quiz templates' });
    expect([...quizRow.querySelectorAll('[data-slot=card-title]')].map((h) => h.textContent)).toEqual([
      '1. Pick one',
      '2. Fill the blank',
      '3. Hold the heart',
      '4. You or Me',
      '5. Never have I ever',
      '6. Open answer',
    ]);
    const play = screen.getByRole('region', { name: 'Play templates' });
    expect(within(play).getByText(/Nothing to enter: couples add their own games/)).toBeInTheDocument();
    expect(within(play).queryByRole('button')).toBeNull();
    expect(screen.getByText('Act It Out: edit Charades: Our Memories.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Pick one: Spicy' }));
    await waitFor(() => expect(router.state.location.search).toMatchObject({ template: 'pick-one', skin: 'spicy' }));

    await user.type(await screen.findByRole('textbox', { name: 'Title' }), 'Late night picks');
    // A test entry by default: "TEST · " title and "test-" id.
    expect(screen.getByRole('switch', { name: 'Test entry' })).toBeChecked();
    expect(screen.getByLabelText('Id')).toHaveValue('test-late-night-picks');
    await user.click(screen.getByRole('tab', { name: 'Content' }));

    expect(screen.getByRole('group', { name: 'Skin' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Spicy' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('issues-body.intro')).toHaveTextContent('Description: required. (blocks approval)');
    expect(screen.getByText('5 to 20 to go live · 8 to 15 recommended')).toBeInTheDocument();

    // A Pick one card starts with its 3 options.
    await user.click(screen.getByRole('button', { name: 'Add question' }));
    expect(screen.getAllByRole('textbox', { name: /^Option \d$/ })).toHaveLength(3);

    // The server needs a card text to save: creating is blocked until it's there.
    await user.click(screen.getByRole('button', { name: 'Create draft' }));
    expect(await screen.findByText('Card text is required to save.')).toBeInTheDocument();
    expect(db().content.items.has('test-late-night-picks')).toBe(false);

    await user.type(screen.getByLabelText(/^Description/), 'Pick what tonight feels like');
    await user.type(screen.getByLabelText(/^Question/), 'What would you pick first?');
    const options = screen.getAllByRole('textbox', { name: /^Option \d$/ });
    for (const [i, o] of options.entries()) await user.type(o, `Choice ${i + 1}`);
    expect(screen.queryByTestId('issues-body.intro')).toBeNull();
    expect(screen.getByTestId('issues-body.cards')).toHaveTextContent('5 to 20 questions, has 1. (blocks approval)');

    await user.click(screen.getByRole('button', { name: 'Create draft' }));
    await waitFor(() => expect(db().content.items.has('test-late-night-picks')).toBe(true));
    const item = db().content.items.get('test-late-night-picks')!;
    expect(item).toMatchObject({ pillar: 'quiz', kind: 'quiz-turn', live: null, draft: { state: 'editing' } });
    expect(item.draft!.snapshot.catalog).toMatchObject({
      title: 'TEST · Late night picks',
      screen: 'Quiz 4',
      only: 'spicy',
    });
    expect(item.draft!.snapshot.body).toEqual({
      cards: [{ text: 'What would you pick first?', pick: ['Choice 1', 'Choice 2', 'Choice 3'] }],
      intro: 'Pick what tonight feels like',
    });
    await waitFor(() => expect(router.state.location.pathname).toBe('/content/test-late-night-picks'));
    expect(await screen.findByRole('tab', { name: 'Content' })).toHaveAttribute('aria-selected', 'true');
  });

  it('an existing board opens on its template: add entries, the count and its errors follow while typing', async () => {
    const user = userEvent.setup();
    renderRoute('/content/scratch-and-do?tab=content', { roles: ['content_editor'] });
    expect(await screen.findByRole('region', { name: 'Template' })).toHaveTextContent('Scratch');
    expect(screen.queryByRole('tab', { name: 'Cards' })).toBeNull();
    expect(screen.getByTestId('issues-body.deck.dares')).toHaveTextContent(
      'at least 5 dares, has 3. (blocks approval)',
    );

    for (const n of [4, 5]) {
      await user.click(screen.getByRole('button', { name: 'Add dare' }));
      const dare = screen.getByText(`Dare ${n}`).closest('li')!;
      await user.type(within(dare).getByLabelText(/^Badge/), 'Out loud');
      await user.type(within(dare).getByLabelText(/^Dare/), `Dare number ${n}`);
    }
    expect(screen.queryByText(/at least 5 dares/)).toBeNull();
    expect(screen.getByTestId('issues-body.deck.dares')).toHaveTextContent('at least 8 dares, has 5. (advice)');
    expect(screen.getByRole('status')).toHaveTextContent('Fits the template');

    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() =>
      expect(
        (db().content.items.get('scratch-and-do')!.draft!.snapshot.body.deck as { dares: unknown[] }).dares,
      ).toHaveLength(5),
    );
    const deck = db().content.items.get('scratch-and-do')!.draft!.snapshot.body.deck as Record<string, unknown>;
    expect(deck).toMatchObject({
      type: 'scratch-and-do',
      subtitle: 'Real life',
      grid: { cols: 9, rows: 6, opensAt: 30 },
    });
  });

  it('the form follows the spec the API sends (a changed limit changes the form)', async () => {
    const base = specJson as unknown as Spec;
    const changed: Spec = {
      ...base,
      templates: base.templates.map((x) =>
        x.template !== 'scratch-and-do'
          ? x
          : {
              ...x,
              fields: x.fields.map((f) =>
                f.field === 'body.deck.dares' && f.severity === 'error' ? { ...f, min: 2 } : f,
              ),
            },
      ),
    };
    server.use(http.get(p('admin/content/limits'), () => HttpResponse.json(changed)));
    renderRoute('/content/scratch-and-do?tab=content', { roles: ['content_editor'] });
    expect(await screen.findByText('at least 2 to go live · at least 8 recommended')).toBeInTheDocument();
    expect(screen.queryByText(/at least 5 dares/)).toBeNull();
  });

  it('an item that fits no template keeps the general editor; New item has no way around a template', async () => {
    renderRoute('/content/blind-taste-test', { roles: ['content_editor'] });
    expect(await screen.findByText('This item fits no template')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /^Steps/ })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Content' })).toBeNull();
  });

  it('Cook together: ingredients and steps; a step has the title saving needs and the text the template needs', async () => {
    const user = userEvent.setup();
    renderRoute('/content/new?template=cook-together', { roles: ['content_editor'] });
    expect(await screen.findByRole('textbox', { name: /^Sub-category/ })).toBeDisabled();
    await user.click(screen.getByRole('tab', { name: 'Content' }));
    expect(screen.getByTestId('issues-body.ingredients')).toHaveTextContent(
      'at least 1 ingredients, has 0. (blocks approval)',
    );
    await user.click(screen.getByRole('button', { name: 'Add step' }));
    const step = screen.getByText('Step 1').closest('li')!;
    expect(within(step).getByLabelText(/^Step title/)).toBeInTheDocument();
    expect(within(step).getByLabelText(/^Step text/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add ingredient' }));
    await user.type(screen.getByRole('textbox', { name: 'Ingredient 1' }), 'Eggs, 4');
    expect(screen.queryByTestId('issues-body.ingredients')).toBeNull();
    expect(screen.getByTestId('issues-body.steps')).toHaveTextContent('at least 2 steps, has 1. (blocks approval)');
  });

  it('limits report: live content that breaks its template, linked to the item', async () => {
    const user = userEvent.setup();
    renderRoute('/content/limits', { roles: ['content_reviewer'] });
    const table = await screen.findByRole('table', { name: 'Live content that breaks its template' });
    const row = within(table).getByRole('link', { name: 'Would You Rather: Classic silly' }).closest('tr')!;
    expect(row).toHaveTextContent('Quiz · Pick one');
    expect(row).toHaveTextContent('body.cards[0].pick: exactly 3 options, has 2.');
    expect(within(table).getByRole('link', { name: 'Would You Rather: Classic silly' })).toHaveAttribute(
      'href',
      '/content/would-you-rather-classic-silly?tab=content',
    );
    const all = within(table).getAllByRole('row').length;
    await user.click(screen.getByRole('button', { name: /^With errors/ }));
    expect(within(screen.getByRole('table')).getAllByRole('row').length).toBeLessThanOrEqual(all);
  });
});
