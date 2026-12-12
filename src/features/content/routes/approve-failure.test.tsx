// QC 24 panel A1 (owner, 12 Dec: "approving a held item does not save"): every failed approve says
// so in the dialog, which stays open; it never reads as approved.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { db } from '@/mocks/db';
import { server } from '@/mocks/node';
import { p } from '@/mocks/utils';
import { renderRoute } from '@/test/utils';
import { approveFailure } from '../lib/review';
import { ApiError } from '@/lib/api';

const openApprove = async () => {
  const user = userEvent.setup();
  renderRoute('/content/my-perfect-day', { roles: ['content_reviewer'] });
  const b = await screen.findByRole('region', { name: 'Workflow' });
  await user.click(within(b).getByRole('button', { name: 'Approve and publish' }));
  const dialog = await screen.findByRole('dialog', { name: 'Approve and publish' });
  return { user, dialog };
};
const refuse = (status: number, body: Record<string, unknown>, times = 1) => {
  let n = 0;
  server.use(
    http.post(p('admin/content/:id/approve'), () => {
      n += 1;
      return n <= times
        ? HttpResponse.json({ statusCode: status, requestId: 'req-1', ...body }, { status })
        : undefined;
    }),
  );
};

describe('a failed approve says so (QC 24 panel A1)', () => {
  it('HELD_CONTENT the screen did not show: the dialog asks for the confirmation, then approves', async () => {
    refuse(409, { code: 'HELD_CONTENT', message: 'Held content', details: ['body.cards[0].text: held line'] });
    const { user, dialog } = await openApprove();
    await user.click(within(dialog).getByRole('button', { name: 'Approve and publish' }));
    const alert = await within(dialog).findByRole('alert', { name: 'Approve failed' });
    expect(alert).toHaveTextContent('Not approved: confirm the held content');
    expect(alert).toHaveTextContent('body.cards[0].text: held line');
    expect(alert).toHaveTextContent('Request req-1');
    expect(db().content.items.get('my-perfect-day')!.liveVersion).toBe(2);

    // The confirmation is now required before trying again.
    await user.click(within(dialog).getByRole('button', { name: 'Approve and publish' }));
    expect(await within(dialog).findByText('Confirm you checked the held content before approving.')).toBeVisible();
    await user.click(within(dialog).getByRole('checkbox'));
    await user.click(within(dialog).getByRole('button', { name: 'Approve and publish' }));
    await waitFor(() => expect(db().content.items.get('my-perfect-day')!.liveVersion).toBe(3));
  });

  it('a busy server (429): the dialog stays open and says nothing changed', async () => {
    refuse(429, {
      code: 'RATE_LIMITED',
      message: 'Too many requests',
      retryAt: new Date(Date.now() + 30_000).toISOString(),
    });
    const { user, dialog } = await openApprove();
    await user.click(within(dialog).getByRole('button', { name: 'Approve and publish' }));
    const alert = await within(dialog).findByRole('alert', { name: 'Approve failed' });
    expect(alert).toHaveTextContent('Not approved yet: the server is busy');
    expect(screen.getByRole('dialog', { name: 'Approve and publish' })).toBeInTheDocument();
    expect(db().content.items.get('my-perfect-day')!.liveVersion).toBe(2);
  });

  it('a server error (500): the dialog stays open, names the request and says nothing changed', async () => {
    refuse(500, { code: 'INTERNAL', message: 'Internal server error' });
    const { user, dialog } = await openApprove();
    await user.click(within(dialog).getByRole('button', { name: 'Approve and publish' }));
    const alert = await within(dialog).findByRole('alert', { name: 'Approve failed' });
    expect(alert).toHaveTextContent('Not approved: the server did not answer');
    expect(alert).toHaveTextContent('Nothing changed; try again.');
    expect(alert).toHaveTextContent('Request req-1');
    expect(db().content.items.get('my-perfect-day')!.liveVersion).toBe(2);
  });

  it('a session that ended under the approve reads as not saved', () => {
    const f = approveFailure(new ApiError('unauthorized', { status: 401, unsaved: true }));
    expect(f.title).toBe('Not approved: your session ended');
    expect(f.message).toMatch(/was not saved/);
  });
});
