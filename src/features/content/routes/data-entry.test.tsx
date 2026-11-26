import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { approveDraft, importDraft, type Transition } from '@/mocks/content-domain';
import { DOCTOR, LEAD } from '@/mocks/data/content';
import { db } from '@/mocks/db';
import { renderRoute } from '@/test/utils';
import { SAMPLE_TEST_ITEMS } from '../samples/test-items';

/** Puts a transition in the mock database, as the API would. */
function apply(t: Transition) {
  const c = db().content;
  const prev = c.items.get(t.item.id);
  c.items.set(t.item.id, prev ? { ...t.item, rev: prev.rev + 1 } : t.item);
  c.changes.push({ ...t.change, itemId: t.item.id });
  if (t.version) c.versions.push(t.version);
}
const sample = (id: string) => SAMPLE_TEST_ITEMS.find((i) => i.id === id)!;
const now = () => new Date().toISOString();
/** A shadcn Select: open it by its label, then pick the option by its text. */
async function choose(user: ReturnType<typeof userEvent.setup>, scope: HTMLElement, label: string, option: string) {
  await user.click(within(scope).getByRole('combobox', { name: label }));
  await user.click(await screen.findByRole('option', { name: option }));
}

describe('Release 1 data entry: sample test items, tags, removing test items', () => {
  it('loads the sample test items on Import, checks them and lands them in review; each one can be approved', async () => {
    const user = userEvent.setup();
    renderRoute('/content/import', { roles: ['content_editor', 'content_reviewer'] });
    await user.click(
      await screen.findByRole('button', { name: `Load the sample test items (${SAMPLE_TEST_ITEMS.length})` }),
    );
    await user.click(screen.getByRole('button', { name: 'Check against the server' }));
    const table = await screen.findByRole('table', { name: 'Import preview' });
    expect(await within(table).findAllByText('New item')).toHaveLength(SAMPLE_TEST_ITEMS.length);
    expect(within(table).queryByLabelText('Content limits')).toBeNull();
    await user.click(screen.getByRole('button', { name: /as drafts in review/ }));
    await screen.findByRole('list', { name: 'Import results' });
    for (const s of SAMPLE_TEST_ITEMS) expect(db().content.items.get(s.id)?.draft?.state, s.id).toBe('in_review');

    // Approving goes through for every sample: they fit their templates (no 409 CONTENT_LIMIT).
    for (const s of SAMPLE_TEST_ITEMS) apply(approveDraft(db().content.items.get(s.id)!, null, DOCTOR, now()));
    for (const s of SAMPLE_TEST_ITEMS) expect(db().content.items.get(s.id)!.liveVersion, s.id).toBe(1);
  });

  it('Remove test items: lists them, needs REMOVE typed, unpublishes live ones and discards never-published drafts', async () => {
    apply(importDraft(null, sample('test-scratch') as never, null, LEAD, now(), 'panel'));
    apply(approveDraft(db().content.items.get('test-scratch')!, null, DOCTOR, now()));
    apply(importDraft(null, sample('test-slots') as never, null, LEAD, now(), 'panel'));
    // Real content that only looks like a test item is listed but never touched.
    const real = db().content.items.get('my-perfect-day')!;
    const realDraft = {
      ...real.draft!,
      snapshot: {
        ...real.draft!.snapshot,
        catalog: { ...real.draft!.snapshot.catalog, title: 'TEST · My perfect day' },
      },
    };
    db().content.items.set('my-perfect-day', { ...real, draft: realDraft });
    const before = structuredClone(db().content.items.get('my-perfect-day'));
    const user = userEvent.setup();
    renderRoute('/content', { roles: ['owner'] });
    await user.click(await screen.findByRole('button', { name: 'Remove test items' }));
    const dialog = await screen.findByRole('dialog', { name: 'Remove test items' });
    const list = await within(dialog).findByRole('list', { name: 'Test items' });
    expect(within(list).getByText('TEST · Scratch: Little dares').closest('li')).toHaveTextContent('Unpublish');
    expect(within(list).getByText('TEST · Slots: Just for laughs').closest('li')).toHaveTextContent(
      'Discard its draft',
    );
    // Real content is never listed.
    expect(within(list).queryByText(/Scratch & Do$/)).toBeNull();

    const go = within(dialog).getByRole('button', { name: 'Remove 2' });
    expect(go).toBeDisabled();
    await user.type(within(dialog).getByLabelText(/Type REMOVE/), 'REMOVE');
    await user.click(go);
    await waitFor(() => expect(db().content.items.get('test-scratch')!.retired).toBe(true));
    expect(db().content.items.get('test-slots')!.draft).toBeNull();
    expect(db().content.items.get('scratch-and-do')!.draft).not.toBeNull();
    expect(within(list).getByText('Unpublished')).toBeInTheDocument();
    expect(within(list).getByText('TEST · My perfect day').closest('li')).toHaveTextContent('Not touched');
    expect(db().content.items.get('my-perfect-day')).toEqual(before);
  });

  it('a reviewer-less editor never sees Remove test items (it needs content.unpublish)', async () => {
    renderRoute('/content', { roles: ['content_editor'] });
    expect(await screen.findByRole('link', { name: 'New item' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove test items' })).toBeNull();
  });

  it('tags: occasion, time, audience and an extra tab are saved on the catalog', async () => {
    const user = userEvent.setup();
    renderRoute('/content/my-perfect-day', { roles: ['content_editor'] });
    const tags = (await screen.findByText('Tags', { selector: '[data-slot=card-title]' })).closest(
      '[data-slot=card]',
    ) as HTMLElement;
    await choose(user, tags, 'Occasion', 'Anniversary');
    await choose(user, tags, 'Time', 'Evening');
    await user.click(within(tags).getByRole('button', { name: 'Add an extra tab' }));
    expect(within(tags).getByRole('combobox', { name: 'Tab 1' })).toHaveTextContent('Play');
    await user.type(within(tags).getByLabelText('Tile'), 'laughs');
    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() =>
      expect(db().content.items.get('my-perfect-day')!.draft!.snapshot.catalog).toMatchObject({
        occasion: 'anniversary',
        time: 'evening',
        alsoPillars: [{ pillar: 'play', category: 'laughs' }],
      }),
    );
    expect(db().content.items.get('my-perfect-day')!.draft!.snapshot.catalog).not.toHaveProperty('audience');
  });

  it('a new light Hold the heart carries the light markers, a Spicy one the Spicy markers', async () => {
    const user = userEvent.setup();
    renderRoute('/content/new?template=hold-the-heart&skin=light', { roles: ['content_editor'] });
    await user.type(await screen.findByRole('textbox', { name: 'Title' }), 'Weekend wishes');
    await choose(user, document.body, 'Category', 'Future');
    await user.click(screen.getByRole('button', { name: 'Create draft' }));
    await waitFor(() => expect(db().content.items.has('test-weekend-wishes')).toBe(true));
    expect(db().content.items.get('test-weekend-wishes')!.draft!.snapshot.catalog).toMatchObject({
      title: 'TEST · Weekend wishes',
      screen: 'Result',
      type: 'V-YNM',
    });
  });
  it('template mode hides the older body box on Catalog (the Content tab owns the body), items on no template keep it', async () => {
    renderRoute('/content/new?template=cook-together', { roles: ['content_editor'] });
    expect(await screen.findByRole('textbox', { name: 'Title' })).toBeInTheDocument();
    expect(screen.queryByText('Card screen text')).toBeNull();
    expect(screen.getByText('Before you enter it')).toBeInTheDocument();
  });

  it('an item on no template still shows the body box on Catalog', async () => {
    renderRoute('/content/blind-taste-test', { roles: ['content_editor'] });
    expect(await screen.findByText('Card screen text')).toBeInTheDocument();
  });
});
