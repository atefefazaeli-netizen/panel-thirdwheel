import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { http, HttpResponse } from 'msw';
import { approveDraft, importDraft, type Transition } from '@/mocks/content-domain';
import { server } from '@/mocks/node';
import { p } from '@/mocks/utils';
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
    await waitFor(() => expect(screen.getByRole('button', { name: 'Check against the server' })).toBeEnabled());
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

  it('item editor: Audience offers All couples, Two women, Two men; Also in Warm-up adds and removes warm-up; Connect again is listed', async () => {
    const user = userEvent.setup();
    renderRoute('/content/my-perfect-day', { roles: ['content_editor'] });
    const tags = (await screen.findByText('Tags', { selector: '[data-slot=card-title]' })).closest(
      '[data-slot=card]',
    ) as HTMLElement;
    expect(
      within(tags).getByText(/Two women or Two men shows only to couples whose genders both match/),
    ).toBeInTheDocument();
    expect(within(tags).queryByText(/Occasion, time and audience only lift/)).toBeNull();
    expect(within(tags).queryByText('A light lift for that gender only.')).toBeNull();
    await user.click(within(tags).getByRole('combobox', { name: 'Audience' }));
    expect((await screen.findAllByRole('option')).map((o) => o.textContent)).toEqual([
      'All couples',
      'Two women',
      'Two men',
    ]);
    await user.click(screen.getByRole('option', { name: 'Two men' }));
    const warm = within(tags).getByRole('switch', { name: 'Also in Warm-up' });
    await user.click(warm);
    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() =>
      expect(db().content.items.get('my-perfect-day')!.draft!.snapshot.catalog).toMatchObject({
        audience: 'two-men',
        alsoIn: ['warm-up'],
      }),
    );
    await user.click(warm);
    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() =>
      expect(db().content.items.get('my-perfect-day')!.draft!.snapshot.catalog).not.toHaveProperty('alsoIn'),
    );
    await user.click(screen.getByRole('combobox', { name: 'Category' }));
    expect(await screen.findByRole('option', { name: 'Connect again' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Warm-up' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Clear/ })).toBeNull();
  });

  it('item editor: an existing item gets an image the same way, and it is saved with the draft', async () => {
    const user = userEvent.setup();
    renderRoute('/content/my-perfect-day', { roles: ['content_editor'] });
    const png = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4])], 'day.png', { type: 'image/png' });
    await user.upload(await screen.findByLabelText('Choose an image'), png);
    expect(await screen.findByAltText('The item’s image')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() =>
      expect(String(db().content.items.get('my-perfect-day')!.draft?.snapshot.catalog.photo)).toMatch(
        /^content\/media\/[a-f0-9]{32}\.png$/,
      ),
    );
  });

  it('Replace and Remove change the draft only: the published image stays until a reviewer approves', async () => {
    const published = 'content/media/' + 'a'.repeat(32) + '.png';
    const item = db().content.items.get('my-perfect-day')!;
    db().content.items.set('my-perfect-day', {
      ...item,
      live: { ...item.live!, catalog: { ...item.live!.catalog, photo: published } },
      draft: null,
    });
    const user = userEvent.setup();
    renderRoute('/content/my-perfect-day', { roles: ['content_editor'] });
    expect(await screen.findByRole('button', { name: 'Replace the image' })).toBeInTheDocument();
    const png = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 9, 9, 9, 9])], 'new.png', { type: 'image/png' });
    await user.upload(screen.getByLabelText('Choose an image'), png);
    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(db().content.items.get('my-perfect-day')!.draft).not.toBeNull());
    const replaced = db().content.items.get('my-perfect-day')!;
    expect(String(replaced.draft!.snapshot.catalog.photo)).toMatch(/^content\/media\/[a-f0-9]{32}\.png$/);
    expect(replaced.draft!.snapshot.catalog.photo).not.toBe(published);
    expect(replaced.live!.catalog.photo).toBe(published);

    await user.click(screen.getByRole('button', { name: 'Remove the image' }));
    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() =>
      expect(db().content.items.get('my-perfect-day')!.draft!.snapshot.catalog).not.toHaveProperty('photo'),
    );
    expect(db().content.items.get('my-perfect-day')!.live!.catalog.photo).toBe(published);
  });

  it('the server refuses any other audience value (400 INVALID_CONTENT)', async () => {
    const { validateSnapshot } = await import('@/mocks/content-domain');
    const base = {
      catalog: { title: 'x', where: ['anywhere'], category: 'laughs', minutes: 5 },
      body: { deck: { type: 'V-YNM' } },
    };
    for (const ok of ['two-women', 'two-men', 'women', 'men'])
      expect(validateSnapshot({ ...base, catalog: { ...base.catalog, audience: ok } }, 'type-quiz')).toEqual([]);
    expect(validateSnapshot({ ...base, catalog: { ...base.catalog, audience: 'everyone' } }, 'type-quiz')).toContain(
      'catalog.audience: one of two-women, two-men, women, men',
    );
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

  it('Cook together: Order on Catalog, saved as catalog.order, cleared by emptying it, validated', async () => {
    const user = userEvent.setup();
    apply(importDraft(null, sample('test-cook-together') as never, null, LEAD, now(), 'panel'));
    renderRoute('/content/test-cook-together', { roles: ['content_editor'] });
    const order = await screen.findByRole('spinbutton', { name: 'Order' });
    expect(
      screen.getByText(/Lower numbers show first in the Explore tab and when two recipes suit a couple equally/),
    ).toBeInTheDocument();
    await user.type(order, '0');
    expect(await screen.findByText('A whole number from 1 to 9999.')).toBeInTheDocument();
    await user.clear(order);
    await user.type(order, '12');
    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() =>
      expect(db().content.items.get('test-cook-together')!.draft!.snapshot.catalog).toMatchObject({ order: 12 }),
    );
    await user.clear(screen.getByRole('spinbutton', { name: 'Order' }));
    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() =>
      expect(db().content.items.get('test-cook-together')!.draft!.snapshot.catalog).not.toHaveProperty('order'),
    );
  });

  it('Interests on every item: the app’s interests or a whole group, saved as catalog.interests', async () => {
    const user = userEvent.setup();
    renderRoute('/content/my-perfect-day', { roles: ['content_editor'] });
    await user.click(await screen.findByText(/^Creative \(/));
    await user.click(
      within(screen.getByRole('group', { name: 'Interests: Creative' })).getByRole('button', { name: 'Any Creative' }),
    );
    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() =>
      expect(db().content.items.get('my-perfect-day')!.draft!.snapshot.catalog).toMatchObject({
        interests: ['Creative'],
      }),
    );
  });

  it('Interests on a server without the list: says so, keeps what is saved, items still save', async () => {
    const user = userEvent.setup();
    server.use(
      http.get(p('admin/content/interests'), () =>
        HttpResponse.json({ statusCode: 404, message: 'Cannot GET' }, { status: 404 }),
      ),
    );
    const item = db().content.items.get('my-perfect-day')!;
    const withPottery = <T extends { catalog: object }>(snap: T): T => ({
      ...snap,
      catalog: { ...snap.catalog, interests: ['Pottery'] },
    });
    db().content.items.set('my-perfect-day', {
      ...item,
      ...(item.live ? { live: withPottery(item.live) } : {}),
      ...(item.draft ? { draft: { ...item.draft, snapshot: withPottery(item.draft.snapshot) } } : {}),
    });
    renderRoute('/content/my-perfect-day', { roles: ['content_editor'] });
    expect(
      await screen.findByText('Interests need the server update. Anything already saved is kept.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Pottery/ })).toHaveAttribute('aria-pressed', 'true');
    await choose(
      user,
      (await screen.findByText('Tags', { selector: '[data-slot=card-title]' })).closest(
        '[data-slot=card]',
      ) as HTMLElement,
      'Time',
      'Evening',
    );
    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() =>
      expect(db().content.items.get('my-perfect-day')!.draft!.snapshot.catalog).toMatchObject({
        time: 'evening',
        interests: ['Pottery'],
      }),
    );
  });

  it('Order is on every item: its place in its Explore tab, saved as catalog.order', async () => {
    const user = userEvent.setup();
    renderRoute('/content/my-perfect-day', { roles: ['content_editor'] });
    const order = await screen.findByRole('spinbutton', { name: 'Order' });
    expect(screen.getByText(/Lower numbers show first in this item’s Explore tab/)).toBeInTheDocument();
    await user.type(order, '3');
    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() =>
      expect(db().content.items.get('my-perfect-day')!.draft!.snapshot.catalog).toMatchObject({ order: 3 }),
    );
  });

  it('Recipe order: recipes by number, then none; duplicates and gaps flagged; sortable', async () => {
    const user = userEvent.setup();
    const recipe = sample('test-cook-together') as { catalog: Record<string, unknown> };
    for (const [id, title, order] of [
      ['test-r-soup', 'TEST · Soup', 3],
      ['test-r-tacos', 'TEST · Tacos', 1],
      ['test-r-curry', 'TEST · Curry', 3],
      ['test-r-bread', 'TEST · Bread', null],
    ] as const)
      apply(
        importDraft(
          null,
          { ...(recipe as object), id, catalog: { ...recipe.catalog, title, ...(order ? { order } : {}) } } as never,
          null,
          LEAD,
          now(),
          'panel',
        ),
      );
    renderRoute('/content', { roles: ['content_editor'] });
    await user.click(await screen.findByRole('button', { name: 'Recipe order' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('Same number: 3')).toBeInTheDocument();
    expect(within(dialog).getByText('Gaps: 2')).toBeInTheDocument();
    const titles = () =>
      within(dialog)
        .getAllByRole('link')
        .map((a) => a.textContent)
        .filter((t) => t?.startsWith('TEST · '));
    expect(titles()).toEqual(['TEST · Tacos', 'TEST · Curry', 'TEST · Soup', 'TEST · Bread']);
    await user.click(within(dialog).getByRole('button', { name: 'Sort by recipe' }));
    expect(titles()).toEqual(['TEST · Bread', 'TEST · Curry', 'TEST · Soup', 'TEST · Tacos']);
  });

  it('an item on no template still shows the body box on Catalog', async () => {
    renderRoute('/content/blind-taste-test', { roles: ['content_editor'] });
    expect(await screen.findByText('Card screen text')).toBeInTheDocument();
  });
});
