import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { db } from '@/mocks/db';
import { renderRoute } from '@/test/utils';
import { contentApi } from '../api/content-api';

const bar = () => screen.findByRole('region', { name: 'Workflow' });

// Server `561eda46` (7 Dec): delete a record that isn't live, and an import that moves a record
// that isn't live to the file's tab and type ("moved from").
describe('delete content and import moves (data entry, 7 Dec)', () => {
  it('deletes an item that was never approved after its code is typed, and frees its id', async () => {
    const user = userEvent.setup();
    renderRoute('/content/date-night-jar', { roles: ['content_editor'] });
    await user.click(within(await bar()).getByRole('button', { name: 'Delete' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Delete this item?' });
    expect(dialog).toHaveTextContent('its id and code are free again');
    const go = within(dialog).getByRole('button', { name: 'Delete item' });
    expect(go).toBeDisabled();
    await user.type(within(dialog).getByRole('textbox'), 'd-1-09');
    await user.click(go);
    await waitFor(() => expect(db().content.items.has('date-night-jar')).toBe(false));
    expect(await screen.findByRole('table', { name: 'Content items' })).toBeInTheDocument();
    expect(db().audit.some((a) => a.action === 'content.delete' && a.target === 'content:date-night-jar')).toBe(true);
    // The change log stays, with a `deleted` entry (server 561eda46).
    expect(
      db().content.changes.find((c) => c.itemId === 'date-night-jar' && c.action === 'deleted')?.meta?.deleted,
    ).toEqual({ code: 'D-1-09', pillar: 'do', kind: 'do-home' });
  });

  it('a live item offers no Delete, and the server refuses one (409 CONTENT_LIVE); a reviewer never sees it', async () => {
    renderRoute('/content/blind-taste-test', { roles: ['owner'] });
    expect(within(await bar()).queryByRole('button', { name: 'Delete' })).toBeNull();
    const item = await contentApi.get('blind-taste-test');
    await expect(contentApi.remove('blind-taste-test', item.rev)).rejects.toMatchObject({ code: 'CONTENT_LIVE' });
    expect(db().content.items.has('blind-taste-test')).toBe(true);
  });

  it('an unpublished item can be deleted; a content reviewer has no Delete', async () => {
    renderRoute('/content/phone-stack', { roles: ['content_reviewer'] });
    const b = await bar();
    expect(within(b).getByRole('button', { name: 'Restore' })).toBeInTheDocument();
    expect(within(b).queryByRole('button', { name: 'Delete' })).toBeNull();
  });

  it('list: deletes the selected items that aren’t live and leaves the live ones', async () => {
    const user = userEvent.setup();
    renderRoute('/content?limit=100', { roles: ['owner'] });
    const table = await screen.findByRole('table', { name: 'Content items' });
    const rowOf = async (title: RegExp) => (await within(table).findByText(title)).closest('tr')!;
    for (const t of [/^Phone stack$/i, /^Date night jar$/i, /^Blind taste test$/i])
      await user.click(within(await rowOf(t)).getByRole('checkbox', { name: 'Select row' }));
    await user.click(screen.getByRole('button', { name: 'Delete 2 not live' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Delete 2 items?' });
    expect(dialog).toHaveTextContent('1 live item stays: unpublish first to delete.');
    await user.type(within(dialog).getByRole('textbox'), 'delete 2');
    await user.click(within(dialog).getByRole('button', { name: 'Delete 2' }));
    await waitFor(() => expect(db().content.items.has('phone-stack')).toBe(false));
    expect(db().content.items.has('date-night-jar')).toBe(false);
    expect(db().content.items.has('blind-taste-test')).toBe(true);
  });

  it('import: a record that isn’t live moves to the file’s type (“Moves from”); a live one is still refused', async () => {
    const user = userEvent.setup();
    renderRoute('/content/import', { roles: ['content_editor'] });
    const jar = db().content.items.get('date-night-jar')!;
    const snap = jar.draft!.snapshot;
    const live = db().content.items.get('blind-taste-test')!;
    await user.click(await screen.findByRole('textbox', { name: 'Items' }));
    await user.paste(
      JSON.stringify([
        { id: 'date-night-jar', pillar: 'do', kind: 'do-outside', catalog: snap.catalog, body: snap.body },
        {
          id: 'blind-taste-test',
          pillar: 'do',
          kind: live.kind === 'do-outside' ? 'do-home' : 'do-outside',
          catalog: { title: 'x' },
          body: snap.body,
        },
      ]),
    );
    const table = await screen.findByRole('table', { name: 'Import preview' });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Check against the server' })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: 'Check against the server' }));
    expect(await within(table).findByLabelText('Moved')).toHaveTextContent(
      'Moves from Do › Do at home to Do › Do outside: the old record isn’t live',
    );
    expect(within(table).getByText(/Unpublish it first to change its tab or type/)).toBeInTheDocument();
    // A move is a change even when every field reads the same: it isn't skipped as "nothing new".
    expect(within(table).queryByText('Skipped: nothing new')).toBeNull();
    expect(db().content.items.get('date-night-jar')!.kind).toBe('do-home');
    // It has a draft: replacing it is ticked as for any import.
    await user.click(within(table).getByRole('checkbox', { name: /Replace the draft of/ }));

    await user.click(screen.getByRole('button', { name: /as drafts in review/ }));
    const results = await screen.findByRole('list', { name: 'Import results' });
    expect(within(results).getByLabelText('Moved')).toHaveTextContent('Moved from Do › Do at home');
    const moved = db().content.items.get('date-night-jar')!;
    expect(moved.kind).toBe('do-outside');
    expect(moved.draft!.state).toBe('in_review');
    expect(db().content.items.get('blind-taste-test')!.kind).toBe(live.kind);
    expect(
      db().content.changes.find((c) => c.itemId === 'date-night-jar' && c.action === 'imported')?.meta?.movedFrom,
    ).toEqual({ pillar: 'do', kind: 'do-home' });
  });
});
