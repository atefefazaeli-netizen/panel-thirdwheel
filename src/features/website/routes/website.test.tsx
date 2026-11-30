import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError } from '@/lib/api';
import { apiUrl } from '@/lib/api/client';
import { OWNER_ONLY_PERMISSIONS, BUILTIN_ROLES, customRoleProblems } from '@/lib/permissions';
import { websiteDefaults } from '@/mocks/data/website';
import { db } from '@/mocks/db';
import { renderRoute, signInAs } from '@/test/utils';
import { homeSchema, settingsSchema, textPageSchema } from '../schemas/content';

const publicContent = async () =>
  (await (await fetch(apiUrl('website/content'))).json()) as {
    version: number;
    documents: Record<string, { hero?: { subline: string }; intro?: string }>;
  };
/** A 1 × 1 PNG is enough for the mock, which checks the signature like the API does. */
const pngFile = (name = 'share.png') =>
  new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])], name, { type: 'image/png' });

describe('Website content form rules', () => {
  it('links must be https, emails must be emails, text must be plain', () => {
    const d = websiteDefaults();
    expect(settingsSchema.safeParse(d.settings).success).toBe(true);
    expect(homeSchema.safeParse(d.home).success).toBe(true);
    expect(textPageSchema.safeParse(d.terms).success).toBe(true);
    const issue = (v: object) => settingsSchema.safeParse({ ...d.settings, ...v }).error?.issues[0]?.message;
    expect(issue({ appStoreUrl: 'http://apps.apple.com/app/id1' })).toBe('Must start with https://');
    expect(issue({ playStoreUrl: 'javascript:alert(1)' })).toBe('Must start with https://');
    expect(issue({ supportEmail: 'nope' })).toBe('Must be an email address.');
    expect(issue({ companyName: '<b>Acme</b>' })).toBe('Plain text only: HTML tags are not shown on the website.');
    const page = d.terms as { sections: { heading: string; body: string }[] };
    expect(
      textPageSchema.safeParse({ ...page, sections: [{ heading: 'A', body: '<script>alert(1)</script>' }] }).success,
    ).toBe(false);
    expect(textPageSchema.safeParse({ ...page, sections: [] }).error?.issues[0]?.message).toBe(
      'A page needs at least one section.',
    );
    expect(homeSchema.safeParse({ ...d.home, steps: [] }).success).toBe(false);
  });

  it('the website permissions are Owner-only: no other built-in role holds them and no custom role can', () => {
    for (const perm of ['website.read', 'website.edit', 'website.publish'] as const) {
      expect(OWNER_ONLY_PERMISSIONS).toContain(perm);
      expect(
        BUILTIN_ROLES.filter((r) => (r.permissions as readonly string[]).includes(perm)).map((r) => r.key),
      ).toEqual(['owner']);
      expect(customRoleProblems([perm]).join(' ')).toContain(perm);
    }
  });
});

describe('Website section (mock API)', () => {
  // The test page has no toast area, so the messages are read from the calls.
  let ok: ReturnType<typeof vi.spyOn>;
  let bad: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    ok = vi.spyOn(toast, 'success');
    bad = vi.spyOn(toast, 'error');
  });
  afterEach(() => vi.restoreAllMocks());
  const said = (spy: ReturnType<typeof vi.spyOn>, text: string | RegExp) =>
    waitFor(() =>
      expect(spy.mock.calls.map((c: unknown[]) => String(c[0]))).toEqual(
        expect.arrayContaining([expect.stringMatching(text)]),
      ),
    );

  it('lists every document with its state and what is still to fill in', async () => {
    renderRoute('/website');
    const table = await screen.findByRole('table', { name: 'Website documents' });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(8);
    expect(rows.map((r) => within(r).getAllByRole('cell')[0]!.textContent)).toEqual(
      expect.arrayContaining([expect.stringContaining('Site settings'), expect.stringContaining('Privacy Policy')]),
    );
    const terms = rows.find((r) => r.textContent?.includes('Terms of Use'))!;
    expect(within(terms).getByText('Published')).toBeInTheDocument();
    expect(within(terms).getByText('Launch content')).toBeInTheDocument();
    expect(within(terms).getByText('3 placeholders')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Open the website/ })).toHaveAttribute('href', 'https://site.example.test');
  });

  it('edit → save draft → publish: the public content changes only on publish, and each step says what happened', async () => {
    const user = userEvent.setup();
    renderRoute('/website/home');
    const subline = await screen.findByRole('textbox', { name: 'Line under the headline' });
    const publish = screen.getByRole('button', { name: 'Publish' });
    expect(publish).toBeDisabled();
    await user.clear(subline);
    await user.type(subline, 'A new line from the panel.');
    expect(await screen.findByText('Unsaved edits')).toBeInTheDocument();
    expect(publish).toBeDisabled();

    await user.click(screen.getAllByRole('button', { name: 'Save draft' })[0]!);
    await said(ok, 'Draft saved. The website does not change until you publish.');
    expect(await screen.findByText('Draft not published')).toBeInTheDocument();
    expect((await publicContent()).documents.home!.hero!.subline).toBe('You two will love it.');

    await user.click(await screen.findByRole('button', { name: 'Publish' }));
    const dialog = await screen.findByRole('dialog', { name: 'Publish Home page?' });
    expect(within(dialog).getByText('Top of the page')).toBeInTheDocument();
    await user.type(within(dialog).getByRole('textbox', { name: 'Note (optional)' }), 'New hero line');
    await user.click(within(dialog).getByRole('button', { name: 'Publish' }));
    await said(ok, 'Published version 1. The website is showing it.');
    const pub = await publicContent();
    expect(pub.version).toBe(1);
    expect(pub.documents.home!.hero!.subline).toBe('A new line from the panel.');
    expect(
      db()
        .audit.slice(0, 2)
        .map((a) => a.action),
    ).toEqual(['website.publish', 'website.draft']);
    expect(JSON.stringify(db().audit.slice(0, 2))).not.toContain('A new line from the panel.');
    expect(await screen.findByText('Published')).toBeInTheDocument();
  });

  it('a refresh that fails is said plainly and can be asked again', async () => {
    const user = userEvent.setup();
    db().website.refreshOk = false;
    renderRoute('/website/support');
    const intro = await screen.findByRole('textbox', { name: 'Intro (optional)' });
    await user.type(intro, ' Ask us anything.');
    await user.click(screen.getAllByRole('button', { name: 'Save draft' })[0]!);
    await screen.findByText('Draft not published');
    await user.click(screen.getByRole('button', { name: 'Publish' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Publish' }));
    expect(await screen.findByText('Published, but the website has not refreshed yet')).toBeInTheDocument();
    expect((await publicContent()).documents.support!.intro).toContain('Ask us anything.');
    db().website.refreshOk = true;
    await user.click(screen.getByRole('button', { name: 'Refresh the website now' }));
    await said(ok, 'The website is showing the published content.');
    await waitFor(() =>
      expect(screen.queryByText('Published, but the website has not refreshed yet')).not.toBeInTheDocument(),
    );
  });

  it('a conflict keeps the edits on screen and offers to load the latest', async () => {
    const user = userEvent.setup();
    renderRoute('/website/crisis');
    const title = await screen.findByRole('textbox', { name: 'Title' });
    await user.type(title, ' now');
    // Someone else saves the same document from another window.
    db().website.docs.crisis = { draft: null, rev: 3, updatedAt: null, updatedByName: 'Other Owner' };
    await user.click(screen.getAllByRole('button', { name: 'Save draft' })[0]!);
    expect(await screen.findByText('Changed by someone else')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('Crisis helplines now');
    expect(screen.getByRole('button', { name: 'Load the latest' })).toBeInTheDocument();
  });

  it('the form refuses bad input before anything is sent', async () => {
    const user = userEvent.setup();
    renderRoute('/website/settings');
    const link = await screen.findByRole('textbox', { name: 'App Store link' });
    await user.type(link, 'http://apps.apple.com/app/id1');
    await user.click(screen.getAllByRole('button', { name: 'Save draft' })[0]!);
    expect(await screen.findByText('Must start with https://')).toBeInTheDocument();
    expect(db().website.docs.settings).toBeUndefined();
  });

  it('history: the launch content is listed, and going back publishes it again as a new version', async () => {
    const user = userEvent.setup();
    signInAs(['owner']);
    const home = websiteDefaults().home as { hero: { subline: string } };
    await api.put('admin/website/home/draft', {
      content: { ...home, hero: { ...home.hero, subline: 'Second' } },
      expectedRev: 0,
    });
    await api.post('admin/website/home/publish', { expectedRev: 1 });
    renderRoute('/website/home?tab=history');
    const table = await screen.findByRole('table', { name: 'Published versions' });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows.map((r) => within(r).getAllByRole('cell')[0]!.textContent?.trim())).toEqual(['v1 Live', 'Launch']);
    await user.click(within(rows[1]!).getByRole('button', { name: 'Go back to this' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Go back to the launch content?' });
    await user.click(within(dialog).getByRole('button', { name: 'Publish it again' }));
    await said(ok, 'The launch content is live again as version 2');
    expect((await publicContent()).documents.home!.hero!.subline).toBe('You two will love it.');
  });

  it('uploading a share image puts its address in the form; a file that is not an image is refused', async () => {
    const user = userEvent.setup({ applyAccept: false });
    renderRoute('/website/support');
    const input = await screen.findByLabelText('Choose a share image');
    await user.upload(input, new File(['<svg onload="alert(1)"/>'], 'x.svg', { type: 'image/svg+xml' }));
    await said(bad, 'Choose a PNG, JPEG or WebP image.');
    // A PNG name and type on bytes that are not an image: the server decides by content.
    await user.upload(input, new File(['<svg onload="alert(1)"/>'], 'x.png', { type: 'image/png' }));
    await said(bad, 'Only PNG, JPEG and WebP images can be uploaded.');
    await user.upload(input, pngFile());
    await said(ok, /Image uploaded \(1200 × 630\)/);
    expect(await screen.findByText('Unsaved edits')).toBeInTheDocument();
    expect(db().website.media.size).toBe(1);
    // Not published yet: the public address answers 404.
    const [file] = [...db().website.media.keys()];
    expect((await fetch(apiUrl(`website/media/${file}`))).status).toBe(404);
  });

  it('for every other role the page is closed and the API refuses reads and writes', async () => {
    for (const role of BUILTIN_ROLES.filter((r) => r.key !== 'owner').map((r) => r.key)) {
      const { unmount } = renderRoute('/website/home', { roles: [role] });
      expect(await screen.findByText('Not available for your role'), role).toBeInTheDocument();
      expect(screen.queryByRole('textbox', { name: 'Line under the headline' })).toBeNull();
      for (const call of [
        () => api.get('admin/website'),
        () => api.put('admin/website/home/draft', { content: websiteDefaults().home, expectedRev: 0 }),
        () => api.post('admin/website/home/publish', { expectedRev: 0 }),
        () => api.post('admin/website/home/revert', { version: 0, expectedRev: 0 }),
        () => api.post('admin/website/refresh', {}),
      ]) {
        const error = await call().catch((e: unknown) => e);
        expect(error).toBeInstanceOf(ApiError);
        expect([role, (error as ApiError).status, (error as ApiError).code]).toEqual([
          role,
          403,
          'INSUFFICIENT_PERMISSION',
        ]);
      }
      unmount();
    }
    expect(db().website.docs).toEqual({});
    expect(db().website.versions).toEqual([]);
  });
});
