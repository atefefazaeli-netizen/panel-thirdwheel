import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { db } from '@/mocks/db';
import { renderRoute } from '@/test/utils';

const T = { timeout: 8000 };

// QC 24 (owner, 12 Dec): bulk approve in the review queue with one held-content tick per item (B4),
// bulk submit from the content list (B4), Save and publish (B6), Replace the live item on import (B7).

/** A second approvable draft in review whose title matches the held list. */
function addHeldDraft(id = 'held-slots') {
  const c = db().content;
  const base = c.items.get('date-slots')!;
  const snapshot = {
    ...base.draft!.snapshot,
    catalog: { ...base.draft!.snapshot.catalog, title: 'Repair walk, 20 minutes' },
  };
  c.items.set(id, { ...structuredClone(base), id, code: null, draft: { ...structuredClone(base.draft!), snapshot } });
}
const audits = (action: string, target?: string) =>
  db().audit.filter((a) => a.action === action && (!target || a.target === `content:${target}`));

describe('QC 24 B4: bulk approve in the review queue', () => {
  it('approves the picked drafts in one go; a held one needs its own tick and is not approved without it', async () => {
    addHeldDraft();
    const user = userEvent.setup();
    renderRoute('/review?id=date-slots', { roles: ['content_reviewer'] });
    await user.click(await screen.findByRole('checkbox', { name: 'Select D-1-06 for bulk approval' }, T));
    await user.click(screen.getByRole('checkbox', { name: 'Select held-slots for bulk approval' }));
    const panel = await screen.findByLabelText('Approve selected', undefined, T);
    expect(panel).toHaveTextContent('Approve 2 selected');
    expect(panel).toHaveTextContent('1 held item waits for its tick');
    await user.click(within(panel).getByRole('button', { name: 'Approve and publish 1' }));

    const results = await within(panel).findByRole('list', { name: 'Results per item' }, T);
    await waitFor(() => expect(db().content.items.get('date-slots')!.liveVersion).toBe(1), T);
    expect(results).toHaveTextContent('Approved and published');
    expect(results).toHaveTextContent('Not done: not sent: it matches held content');
    expect(db().content.items.get('held-slots')!).toMatchObject({ liveVersion: 0, draft: { state: 'in_review' } });
    expect(audits('content.approve', 'date-slots')).toHaveLength(1);
    expect(audits('content.approve', 'held-slots')).toHaveLength(0);

    // Its own tick, then it goes live, recorded as acknowledged.
    await user.click(within(panel).getByRole('checkbox', { name: /I checked held-slots against the held list/ }));
    await user.click(within(panel).getByRole('button', { name: 'Approve and publish 1' }));
    await waitFor(() => expect(db().content.items.get('held-slots')!.liveVersion).toBe(1), T);
    expect(audits('content.approve', 'held-slots')[0]?.meta).toMatchObject({ acknowledgedHeld: true });
  });

  it('an editor (no content.approve) gets no selection', async () => {
    renderRoute('/review', { roles: ['content_editor'] });
    expect(await screen.findByRole('list', { name: 'Drafts in review' }, T)).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: /for bulk approval/ })).toBeNull();
  });
});

describe('QC 24 B4: bulk submit from the content list', () => {
  it('sends the picked drafts in one request and lists each item’s answer', async () => {
    const user = userEvent.setup();
    renderRoute('/content?limit=100', { roles: ['owner'] });
    const table = await screen.findByRole('table', { name: 'Content items' }, T);
    const rowOf = async (title: RegExp) => (await within(table).findByText(title, undefined, T)).closest('tr')!;
    await user.click(within(await rowOf(/^Date night jar$/i)).getByRole('checkbox', { name: 'Select row' }));
    await user.click(screen.getByRole('button', { name: 'Submit drafts for review' }));
    const dialog = await screen.findByRole('dialog', { name: 'Submitted for review' }, T);
    expect(dialog).toHaveTextContent('1 done, 0 not done.');
    expect(within(dialog).getByRole('list', { name: 'Results per item' })).toHaveTextContent('D-1-09 · Date night jar');
    expect(db().content.items.get('date-night-jar')!.draft!.state).toBe('in_review');
    expect(audits('content.submit', 'date-night-jar')).toHaveLength(1);
  });
});

describe('QC 24 B6: Save and publish', () => {
  const bar = () => screen.findByRole('region', { name: 'Workflow' }, T);

  it('staff with edit, submit and approve publish a draft in one step (submit and approve audited)', async () => {
    const user = userEvent.setup();
    renderRoute('/content/date-night-jar', { roles: ['owner'] });
    await user.click(within(await bar()).getByRole('button', { name: 'Save and publish' }));
    const dialog = await screen.findByRole('dialog', { name: 'Save and publish' }, T);
    expect(dialog).toHaveTextContent('goes live as version 1');
    await user.click(within(dialog).getByRole('button', { name: 'Save and publish' }));
    await waitFor(() => expect(db().content.items.get('date-night-jar')!.liveVersion).toBe(1), T);
    expect(db().content.items.get('date-night-jar')!.draft).toBeNull();
    expect(audits('content.submit', 'date-night-jar')).toHaveLength(1);
    // Someone else made the draft: not self-approved (edits saved in the same step would be).
    expect(audits('content.approve', 'date-night-jar')).toHaveLength(1);
  });

  it('held content and an editor without approve get no Save and publish', async () => {
    addHeldDraft();
    db().content.items.get('held-slots')!.draft!.state = 'editing';
    renderRoute('/content/held-slots', { roles: ['owner'] });
    expect(within(await bar()).queryByRole('button', { name: 'Save and publish' })).toBeNull();
  });

  it('a content editor has no Save and publish', async () => {
    renderRoute('/content/date-night-jar', { roles: ['content_editor'] });
    const b = await bar();
    expect(within(b).getByRole('button', { name: 'Submit for review' })).toBeInTheDocument();
    expect(within(b).queryByRole('button', { name: 'Save and publish' })).toBeNull();
  });
});

describe('QC 24 B7: Replace the live item on import', () => {
  it('a live item of another type: ticked, it is unpublished and its new type lands in review, same id and code', async () => {
    const user = userEvent.setup();
    renderRoute('/content/import', { roles: ['owner'] });
    const live = db().content.items.get('blind-taste-test')!;
    const to = live.kind === 'do-outside' ? 'do-home' : 'do-outside';
    const snap = db().content.items.get('date-night-jar')!.draft!.snapshot;
    await user.click(await screen.findByRole('textbox', { name: 'Items' }, T));
    await user.paste(
      JSON.stringify([
        {
          id: 'blind-taste-test',
          code: live.code,
          pillar: 'do',
          kind: to,
          catalog: { ...snap.catalog, title: 'Blind taste test' },
          body: snap.body,
        },
      ]),
    );
    const table = await screen.findByRole('table', { name: 'Import preview' }, T);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Check against the server' })).toBeEnabled(), T);
    await user.click(screen.getByRole('button', { name: 'Check against the server' }));
    expect(await within(table).findByLabelText('Replaces the live item', undefined, T)).toHaveTextContent(
      `Live v${live.liveVersion}`,
    );
    expect(within(table).getByText(/Skipped: live in another type/)).toBeInTheDocument();
    expect(db().content.items.get('blind-taste-test')!).toMatchObject({ kind: live.kind, retired: false });

    await user.click(within(table).getByRole('checkbox', { name: 'Replace the live item D-1-02' }));
    await user.click(screen.getByRole('button', { name: /Import 1 as drafts in review/ }));
    await screen.findByRole('list', { name: 'Import results' }, T);
    expect(db().content.items.get('blind-taste-test')!).toMatchObject({
      id: 'blind-taste-test',
      code: live.code,
      kind: to,
      retired: true,
      draft: { state: 'in_review' },
    });
    expect(audits('content.unpublish', 'blind-taste-test')[0]?.meta).toMatchObject({ replacedOnImport: true });
  });
});
