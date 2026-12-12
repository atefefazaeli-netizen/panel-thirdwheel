import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import type { ContentImage } from '../api/content-api';
import type { ContentItem } from '../api/types';
import { chunks, noBulkRoute, publishActionFor, runBulk, submittable, uploadFiles } from './bulk';
import { decide } from './import-plan';

const item = (id: string, rev: number) => ({ id, rev, liveVersion: 1, draft: null }) as unknown as ContentItem;
const http = (status: number, code?: string) =>
  new ApiError('http', { status, body: { message: 'x', ...(code ? { code } : {}) } as never });

describe('QC 24 B4: bulk calls', () => {
  it('splits into parts of the server maximum and keeps the rows in order', async () => {
    expect(chunks([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    const bulk = vi.fn(async (part: readonly { id: string }[]) => ({
      results: part.map((p) => ({ id: p.id, ok: true })),
      done: part.length,
      refused: 0,
    }));
    const r = await runBulk(
      ['a', 'b', 'c'].map((id) => ({ id, expectedRev: 1 })),
      2,
      bulk,
      () => Promise.reject(new Error('never')),
    );
    expect(bulk).toHaveBeenCalledTimes(2);
    expect(r).toEqual({
      results: [
        { id: 'a', ok: true },
        { id: 'b', ok: true },
        { id: 'c', ok: true },
      ],
      done: 3,
      refused: 0,
    });
  });

  it('an older server (no bulk route: 404) gets one call per item; a refused one never stops the rest', async () => {
    expect(noBulkRoute(http(404))).toBe(true);
    expect(noBulkRoute(http(404, 'CONTENT_NOT_FOUND'))).toBe(false);
    expect(noBulkRoute(http(409, 'HELD_CONTENT'))).toBe(false);
    const single = vi.fn(async (i: { id: string; expectedRev: number }) => {
      if (i.id === 'b') throw http(409, 'HELD_CONTENT');
      return item(i.id, i.expectedRev + 1);
    });
    const r = await runBulk(
      ['a', 'b', 'c'].map((id) => ({ id, expectedRev: 3 })),
      100,
      () => Promise.reject(http(404)),
      single,
    );
    expect(single).toHaveBeenCalledTimes(3);
    expect(r.done).toBe(2);
    expect(r.results[0]).toEqual({ id: 'a', ok: true, rev: 4, draftState: null, liveVersion: 1 });
    expect(r.results[1]).toMatchObject({ id: 'b', ok: false, status: 409, code: 'HELD_CONTENT' });
  });

  it('any other failure of the bulk call is thrown (nothing guessed)', async () => {
    await expect(
      runBulk([{ id: 'a' }], 100, () => Promise.reject(http(403, 'PERMISSION_REQUIRED')), vi.fn()),
    ).rejects.toThrow();
  });

  it('submits only drafts that are not in review yet', () => {
    expect(
      submittable([
        { draftState: 'editing' },
        { draftState: 'in_review' },
        { draftState: null },
        { draftState: 'changes_requested' },
      ]),
    ).toEqual([{ draftState: 'editing' }, { draftState: 'changes_requested' }]);
  });
});

describe('QC 24 B6: Save and publish', () => {
  const STAFF = ['content.read', 'content.edit', 'content.submit', 'content.approve'];
  const draft = (state: 'editing' | 'in_review') => ({ state }) as NonNullable<ContentItem['draft']>;
  const held = { reasons: [] } as unknown as ContentItem['heldMatch'];

  it('only for staff with edit, submit and approve; never held content or a draft already in review', () => {
    expect(publishActionFor({ draft: draft('editing'), heldMatch: null }, STAFF, { dirty: false })).toEqual({
      visible: true,
      enabled: true,
    });
    expect(publishActionFor({ draft: null, heldMatch: null }, STAFF, { dirty: true })).toEqual({
      visible: true,
      enabled: true,
    });
    expect(publishActionFor({ draft: null, heldMatch: null }, STAFF, { dirty: false }).visible).toBe(false);
    expect(publishActionFor({ draft: draft('editing'), heldMatch: held }, STAFF, { dirty: false }).visible).toBe(false);
    expect(publishActionFor({ draft: draft('in_review'), heldMatch: null }, STAFF, { dirty: false }).visible).toBe(
      false,
    );
    expect(
      publishActionFor({ draft: draft('editing'), heldMatch: null }, ['content.edit', 'content.submit'], {
        dirty: true,
      }).visible,
    ).toBe(false);
  });

  it('waits for valid, current, idle forms', () => {
    const base = { draft: draft('editing'), heldMatch: null };
    expect(publishActionFor(base, STAFF, { dirty: true, valid: false })).toMatchObject({
      enabled: false,
      reason: 'Fix the errors first',
    });
    expect(publishActionFor(base, STAFF, { dirty: false, stale: true })).toMatchObject({ enabled: false });
    expect(publishActionFor(base, STAFF, { dirty: false, busy: true })).toMatchObject({
      enabled: false,
      reason: 'Working',
    });
  });
});

describe('QC 24 B5: pictures, several per request', () => {
  const file = (name: string) => new File([new Uint8Array([1])], name, { type: 'image/png' });
  const image = (name: string): ContentImage => ({
    id: name,
    path: `content/media/${name}`,
    url: '',
    contentType: 'image/png',
    size: 1,
    width: 1400,
    height: 1000,
  });

  it('each distinct file once, up to the maximum per request; a refused row maps to null', async () => {
    const [a, b, c] = [file('a.png'), file('b.png'), file('c.png')];
    const many = vi.fn(async (part: readonly File[]) => ({
      items: part.map((f) =>
        f === b
          ? { name: f.name, ok: false as const, code: 'CONTENT_IMAGE_REFUSED', message: 'small' }
          : { name: f.name, ok: true as const, ...image(f.name) },
      ),
    }));
    const one = vi.fn();
    const progress: string[] = [];
    const out = await uploadFiles([a, b, a, c], {
      max: 2,
      many,
      one,
      onProgress: (d, t) => progress.push(`${d}/${t}`),
    });
    expect(many).toHaveBeenCalledTimes(2);
    expect(one).not.toHaveBeenCalled();
    expect(out.get(a)?.path).toBe('content/media/a.png');
    expect(out.get(b)).toBeNull();
    expect(out.get(c)?.path).toBe('content/media/c.png');
    expect(progress).toEqual(['2/3', '3/3']);
  });

  it('an older server refuses `files`: one upload per file from then on', async () => {
    const [a, b, c] = [file('a.png'), file('b.png'), file('c.png')];
    const many = vi.fn(() => Promise.reject(http(400)));
    const one = vi.fn(async (f: File) => {
      if (f === b) throw http(422, 'CONTENT_IMAGE_REFUSED');
      return image(f.name);
    });
    const out = await uploadFiles([a, b, c], { max: 2, many, one });
    expect(many).toHaveBeenCalledTimes(1);
    expect(one).toHaveBeenCalledTimes(3);
    expect([out.get(a)?.path, out.get(b), out.get(c)?.path]).toEqual([
      'content/media/a.png',
      null,
      'content/media/c.png',
    ]);
  });
});

describe('QC 24 B7: replacing a live item on import', () => {
  it('a live item of another type goes in only when Replace is ticked', () => {
    const r = {
      id: 'x',
      status: 'updated' as const,
      replacedLive: 1,
      replacedDraft: 'editing' as const,
      movedFrom: { pillar: 'play' as const, kind: 'type-play' },
    };
    expect(decide(r, { unchanged: false, overwrite: true })).toEqual({ send: false, why: 'live-kept' });
    expect(decide(r, { unchanged: false, overwrite: false, replace: true })).toEqual({ send: true, why: 'replace' });
    expect(
      decide(
        { id: 'y', status: 'rejected', code: 'PILLAR_MISMATCH' },
        { unchanged: false, overwrite: false, replace: true },
      ),
    ).toEqual({ send: false, why: 'rejected' });
  });
});
