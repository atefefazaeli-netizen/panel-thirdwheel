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
    // QC 24 panel B8: 5 dares is what the content spec writes; no "8 dares" advice any more.
    expect(screen.queryByText(/at least 8 dares/)).toBeNull();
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
    // QC 24 panel B8: no "8 recommended" next to it any more.
    expect(await screen.findByText('at least 2 to go live')).toBeInTheDocument();
    expect(screen.queryByText(/at least 5 dares/)).toBeNull();
  });

  it('an item that fits no template keeps the general editor; New item has no way around a template', async () => {
    renderRoute('/content/blind-taste-test', { roles: ['content_editor'] });
    expect(await screen.findByText('This item fits no template')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /^Steps/ })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Content' })).toBeNull();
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
