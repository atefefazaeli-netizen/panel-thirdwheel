import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { errorMessage, ApiError } from '@/lib/api';
import { uid } from '@/mocks/data/users';
import { db } from '@/mocks/db';
import { server } from '@/mocks/node';
import { p } from '@/mocks/utils';
import { renderRoute } from '@/test/utils';

const report = (reporter: string) => db().reports.reports.find((r) => r.reporterId === uid(reporter))!;

describe('reports (mock API)', () => {
  it('opens on the Open queue, oldest first, with counts from the summary and no reported text', async () => {
    const urls: string[] = [];
    server.events.on('request:start', ({ request }) => void urls.push(request.url));
    renderRoute('/reports', { roles: ['safety_reviewer'] });
    const table = await screen.findByRole('table', { name: 'Reports' });
    // 4 open reports + the header row.
    await waitFor(() => expect(within(table).getAllByRole('row')).toHaveLength(5));
    server.events.removeAllListeners();
    expect(urls.some((u) => u.includes('/admin/reports?') && u.includes('status=open'))).toBe(true);
    expect(await screen.findByRole('tab', { name: 'Open (4)' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'In review (1)' })).toBeInTheDocument();
    // Oldest first: the AI creation (3 days) before the wish (hours ago).
    const rows = within(table).getAllByRole('row').slice(1);
    expect(within(rows[0]!).getByText('AI-made quiz or game')).toBeInTheDocument();
    expect(within(rows[3]!).getByText('Small wish')).toBeInTheDocument();
    // Self-harm stands out; the unverified AI report says so; never the reported words.
    expect(within(table).getByText('Self-harm')).toBeInTheDocument();
    expect(within(table).getByText('Text not matched in the chat')).toBeInTheDocument();
    expect(within(table).queryByText(/Sample wish text/)).not.toBeInTheDocument();
  });

  it('filters by reason and AI from the URL, and the All tab shows every status', async () => {
    renderRoute('/reports?status=all&ai=true', { roles: ['owner'] });
    const table = await screen.findByRole('table', { name: 'Reports' });
    await waitFor(() => expect(within(table).getAllByRole('row')).toHaveLength(3));
    cleanup();
    renderRoute('/reports?status=all&reason=self_harm', { roles: ['owner'] });
    const t2 = await screen.findByRole('table', { name: 'Reports' });
    await waitFor(() => expect(within(t2).getAllByRole('row')).toHaveLength(2));
  });

  it('the detail shows the snapshot in its box, both accounts, retention and the moves for this status', async () => {
    const r = report('sara');
    renderRoute(`/reports/${r.id}`, { roles: ['safety_reviewer'] });
    const box = await screen.findByRole('region', { name: 'Reported text' });
    expect(within(box).getByTestId('report-snapshot')).toHaveTextContent('Sample wish text for the mock.');
    expect(within(box).getByText('Sample reporter note.')).toBeInTheDocument();
    expect(screen.getByText('sara@example.com')).toBeInTheDocument();
    expect(screen.getAllByText('Kept until resolved')).toHaveLength(2);
    for (const name of ['Start review', 'Action', 'Dismiss'])
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument();
  });

  it('self-harm and unverified AI reports carry their warnings', async () => {
    renderRoute(`/reports/${report('priya').id}`, { roles: ['safety_reviewer'] });
    expect(await screen.findByText('Self-harm report')).toBeInTheDocument();
    cleanup();
    renderRoute(`/reports/${report('lena').id}`, { roles: ['safety_reviewer'] });
    expect(await screen.findByText(/Text not matched in the chat/)).toBeInTheDocument();
    expect(screen.getByText('Nobody (Third Ear wrote it)')).toBeInTheDocument();
  });

  it('Action needs an outcome, sends expectedVersion and starts the retention clocks', async () => {
    const user = userEvent.setup();
    const r = report('sara');
    const bodies: unknown[] = [];
    server.events.on('request:start', async ({ request }) => {
      if (request.url.endsWith('/status')) bodies.push(await request.clone().json());
    });
    renderRoute(`/reports/${r.id}`, { roles: ['user_moderator'] });
    await user.click(await screen.findByRole('button', { name: 'Action' }));
    const dialog = await screen.findByRole('dialog', { name: 'Action?' });
    await user.click(within(dialog).getByRole('button', { name: 'Action' }));
    expect(await within(dialog).findByText('Choose what was done.')).toBeInTheDocument();
    expect(r.status).toBe('open');

    await user.click(within(dialog).getByRole('combobox'));
    await user.click(await screen.findByRole('option', { name: 'Account warned' }));
    await user.type(within(dialog).getByRole('textbox'), 'Warned by email.');
    await user.click(within(dialog).getByRole('button', { name: 'Action' }));
    await waitFor(() => expect(r.status).toBe('actioned'));
    server.events.removeAllListeners();
    expect(bodies[0]).toEqual({
      status: 'actioned',
      outcome: 'account_warned',
      note: 'Warned by email.',
      expectedVersion: 1,
    });
    expect(r.outcome).toBe('account_warned');
    expect(await screen.findAllByText(/^Deleted on /, { selector: 'dd' })).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
  });

  it('REPORT_STALE: nothing changes, the latest version is loaded, and the copy says to reload', async () => {
    const user = userEvent.setup();
    const r = report('sara');
    renderRoute(`/reports/${r.id}`, { roles: ['safety_reviewer'] });
    await screen.findByRole('button', { name: 'Start review' });
    // Someone else adds a note meanwhile.
    r.staffNotes.push({
      id: 'note_x',
      by: 'staff:x',
      byName: 'Sami Khoury',
      text: 'Taking this one.',
      at: new Date().toISOString(),
    });
    r.version += 1;
    await user.click(screen.getByRole('button', { name: 'Start review' }));
    const dialog = await screen.findByRole('dialog', { name: 'Start review?' });
    await user.click(within(dialog).getByRole('button', { name: 'Start review' }));
    expect(await screen.findByText('Taking this one.')).toBeInTheDocument();
    expect(r.status).toBe('open');
    expect(
      errorMessage(
        new ApiError('http', {
          status: 409,
          body: { statusCode: 409, message: 'x', code: 'REPORT_STALE', requestId: 'r' },
        }),
      ),
    ).toBe('Someone changed this report. Reload it and try again.');
  });

  it('notes are staff only and need reports.act; a read-only role sees no moves or note form', async () => {
    const user = userEvent.setup();
    const r = report('noor');
    renderRoute(`/reports/${r.id}`, { roles: ['safety_reviewer'] });
    await user.type(await screen.findByRole('textbox', { name: 'Add a note' }), 'Asked the clinician.');
    await user.click(screen.getByRole('button', { name: 'Add note' }));
    expect(await screen.findByText('Asked the clinician.')).toBeInTheDocument();
    expect(r.staffNotes.at(-1)!.byName).toBeTruthy();
    expect(db().audit.some((a) => a.action === 'reports.note' && a.target === `report:${r.id}`)).toBe(true);
    cleanup();

    db().staff.customRoles.push({
      key: 'report_reader',
      name: 'Report reader',
      description: '',
      permissions: ['reports.read'],
    });
    renderRoute(`/reports/${r.id}`, { roles: ['report_reader'] });
    await screen.findByRole('region', { name: 'Reported text' });
    expect(screen.queryByRole('button', { name: 'Action' })).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Add a note' })).not.toBeInTheDocument();
  });

  it('a 404 from an API without the reports routes shows an error, not a crash', async () => {
    server.use(
      http.get(p('admin/reports'), () =>
        HttpResponse.json({ statusCode: 404, message: 'Cannot GET', requestId: 'r-404' }, { status: 404 }),
      ),
    );
    renderRoute('/reports', { roles: ['owner'] });
    expect(await screen.findByRole('button', { name: /try again|retry/i })).toBeInTheDocument();
  });
});
