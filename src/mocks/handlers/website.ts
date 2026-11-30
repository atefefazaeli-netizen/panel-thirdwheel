// Website content as in the backend's WEBSITE_API.md: the public published read, and the Owner-only
// panel routes (drafts, publish, versions, revert, refresh, image upload). Every write names the
// document's `rev` (`expectedRev`); a stale one is 409 WEBSITE_CONFLICT. The rules are the
// backend's validateWebsiteContent, here through the panel's own form schemas.
import { http, HttpResponse } from 'msw';
import {
  WEBSITE_KEYS,
  isWebsiteKey,
  type WebsiteContent,
  type WebsiteDocument,
  type WebsiteKey,
  type WebsiteVersion,
} from '@/features/website/api/types';
import { schemaFor } from '@/features/website/schemas/content';
import type { Permission } from '@/lib/permissions';
import { MOCK_WEBSITE_LIMITS, WEBSITE_LABELS, websiteDefaults, type MockWebsiteDoc } from '../data/website';
import { db, recordAudit } from '../db';
import { guard, type MockActor } from '../session';
import { apiError, badRequest, nowIso, p, paginate, readJson } from '../utils';

const API_BASE = p('').replace(/\/$/, '');
const MEDIA_FILE = /^[a-f0-9]{32}\.(png|jpg|webp)$/;
const state = () => db().website;

const stable = (v: unknown): string =>
  Array.isArray(v)
    ? `[${v.map(stable).join(',')}]`
    : v && typeof v === 'object'
      ? `{${Object.keys(v)
          .sort()
          .map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`)
          .join(',')}}`
      : JSON.stringify(v);
const changedFields = (a: WebsiteContent, b: WebsiteContent) =>
  [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => stable(a[k]) !== stable(b[k])).sort();

const latest = (key: WebsiteKey): WebsiteVersion | null =>
  state()
    .versions.filter((v) => v.key === key)
    .reduce<WebsiteVersion | null>((a, v) => (!a || v.version > a.version ? v : a), null);
const live = (key: WebsiteKey): WebsiteContent => structuredClone(latest(key)?.content ?? websiteDefaults()[key]);
const stored = (key: WebsiteKey): MockWebsiteDoc =>
  state().docs[key] ?? { draft: null, rev: 0, updatedAt: null, updatedByName: null };

const TOKENS: Record<string, string> = {
  supportEmail: 'support email',
  privacyEmail: 'privacy email',
  companyName: 'Company legal name',
  companyAddress: 'Registered address',
};
function placeholders(content: WebsiteContent, settings: WebsiteContent): string[] {
  const found: string[] = [];
  const scan = (s: unknown) => {
    if (typeof s !== 'string') return;
    for (const m of s.matchAll(/\{\{(\w+)\}\}|\[\[TBD:\s*([^\]]+)\]\]/g)) {
      if (m[2] !== undefined) found.push(m[2].trim());
      else if (m[1] && TOKENS[m[1]] && !settings[m[1]]) found.push(TOKENS[m[1]]!);
    }
  };
  scan(content.intro);
  if (Array.isArray(content.sections)) for (const s of content.sections as { body?: unknown }[]) scan(s.body);
  if (content.showLastUpdated === true && content.lastUpdated === '') found.push('Last updated date');
  return [...new Set(found)];
}

function view(key: WebsiteKey): WebsiteDocument {
  const doc = stored(key);
  const published = live(key);
  const draft = doc.draft ?? published;
  const l = latest(key);
  return {
    key,
    label: WEBSITE_LABELS[key],
    path: key === 'settings' || key === 'home' ? '/' : `/${key}`,
    rev: doc.rev,
    draft,
    published,
    publishedVersion: l?.version ?? 0,
    changed: changedFields(published, draft),
    placeholders: placeholders(draft, stored('settings').draft ?? live('settings')),
    updatedAt: doc.updatedAt,
    updatedByName: doc.updatedByName,
    publishedAt: l?.publishedAt ?? null,
    publishedByName: l?.publishedByName ?? null,
  };
}

const conflict = () =>
  apiError(
    409,
    'Someone else changed this since you opened it. Load the latest, then make your change again.',
    'WEBSITE_CONFLICT',
  );
const unchanged = () =>
  apiError(409, 'This is already what the website shows. Nothing to publish.', 'WEBSITE_UNCHANGED');
const noDocument = () => badRequest('key must be one of the website documents');

/** The share image must be '', a site path, or an image uploaded here. */
function imageProblem(content: WebsiteContent): string | null {
  const og = (content.seo as { ogImage?: unknown } | undefined)?.ogImage;
  if (typeof og !== 'string' || og === '' || /^\/[A-Za-z0-9/_.-]+$/.test(og)) return null;
  const file = og.startsWith(`${API_BASE}/website/media/`) ? og.slice(`${API_BASE}/website/media/`.length) : '';
  if (!MEDIA_FILE.test(file))
    return 'seo.ogImage must be an image uploaded here, or a path on the site such as /og.png';
  return state().media.has(file) ? null : 'seo.ogImage: that image is not uploaded here. Upload it again.';
}

function validated(key: WebsiteKey, input: unknown): { content: WebsiteContent } | { problems: string[] } {
  const parsed = schemaFor(key).strict().safeParse(input);
  if (!parsed.success)
    return { problems: parsed.error.issues.map((i) => `${i.path.join('.') || 'content'}: ${i.message}`) };
  const problem = imageProblem(parsed.data as WebsiteContent);
  return problem ? { problems: [problem] } : { content: parsed.data as WebsiteContent };
}
const invalid = (problems: string[]) =>
  badRequest('Some fields need attention.', 'INVALID_WEBSITE_CONTENT', { details: problems });

function write(key: WebsiteKey, draft: WebsiteContent | null, me: MockActor): void {
  const doc = stored(key);
  state().docs[key] = { draft, rev: doc.rev + 1, updatedAt: nowIso(), updatedByName: me.name ?? null };
}

function release(
  key: WebsiteKey,
  content: WebsiteContent,
  me: MockActor,
  what: Pick<WebsiteVersion, 'kind' | 'note' | 'revertedFrom'>,
): number {
  const version = (latest(key)?.version ?? 0) + 1;
  write(key, null, me);
  state().versions.push({
    key,
    version,
    content,
    ...what,
    publishedByName: me.name ?? null,
    publishedAt: nowIso(),
  });
  const used = new Set(
    WEBSITE_KEYS.map((k) => (live(k).seo as { ogImage?: string } | undefined)?.ogImage ?? '').map((u) =>
      u.slice(u.lastIndexOf('/') + 1),
    ),
  );
  for (const [file, m] of state().media) m.published = used.has(file);
  return version;
}

const refreshResult = () =>
  !state().refreshConfigured
    ? { configured: false, ok: false, status: null, error: null }
    : state().refreshOk
      ? { configured: true, ok: true, status: 200, error: null }
      : { configured: true, ok: false, status: 503, error: 'The website answered 503.' };

const note = (v: unknown) =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, MOCK_WEBSITE_LIMITS.noteMax) : null;

/** A staff route on one document: the guard first, then the key. */
const onDocument =
  (perm: Permission, fn: (key: WebsiteKey, me: MockActor, request: Request) => Promise<Response> | Response) =>
  ({ request, params }: { request: Request; params: Record<string, string | readonly string[] | undefined> }) =>
    guard(request, perm, (me) => (isWebsiteKey(params.key) ? fn(params.key, me, request) : noDocument()));

export const websiteHandlers = [
  // Public: published content only.
  http.get(p('website/content'), () => {
    const versions = WEBSITE_KEYS.map(latest).filter((v): v is WebsiteVersion => !!v);
    return HttpResponse.json({
      version: versions.reduce((n, v) => n + v.version, 0),
      publishedAt:
        versions
          .map((v) => v.publishedAt)
          .sort()
          .at(-1) ?? null,
      documents: Object.fromEntries(WEBSITE_KEYS.map((k) => [k, live(k)])),
    });
  }),
  http.get(p('website/media/:file'), ({ params }) => {
    const m = state().media.get(String(params.file));
    if (!m?.published) return apiError(404, 'No such image.', 'WEBSITE_MEDIA_NOT_FOUND');
    return new HttpResponse(m.bytes.slice().buffer, { headers: { 'Content-Type': m.contentType } });
  }),

  http.get(p('admin/website'), ({ request }) =>
    guard(request, 'website.read', () =>
      HttpResponse.json({
        documents: WEBSITE_KEYS.map(view),
        siteUrl: state().siteUrl,
        limits: MOCK_WEBSITE_LIMITS,
        refreshConfigured: state().refreshConfigured,
      }),
    ),
  ),

  http.post(p('admin/website/refresh'), ({ request }) =>
    guard(request, 'website.publish', (me) => {
      if (!state().refreshConfigured)
        return apiError(
          409,
          'The website refresh address is not set up on the server.',
          'WEBSITE_REFRESH_NOT_CONFIGURED',
        );
      const r = refreshResult();
      recordAudit(me, 'website.refresh', 'website:all', { ok: r.ok, status: r.status });
      return HttpResponse.json(r);
    }),
  ),

  http.post(p('admin/website/media'), ({ request }) =>
    guard(request, 'website.edit', async (me) => {
      const form = await request.formData().catch(() => null);
      const file = form?.get('file');
      const refuse = (message: string) => apiError(422, message, 'WEBSITE_IMAGE_REFUSED');
      // A Blob by shape: the test runtime's File is not always the same class as the request's.
      if (!file || typeof file === 'string' || typeof (file as Blob).arrayBuffer !== 'function')
        return refuse('Choose an image file to upload.');
      const bytes = new Uint8Array(await (file as Blob).arrayBuffer());
      if (!bytes.length) return refuse('Choose an image file to upload.');
      // The type comes from the bytes, not the name: PNG, JPEG or WebP signatures only.
      const ext =
        bytes[0] === 0x89 && bytes[1] === 0x50
          ? 'png'
          : bytes[0] === 0xff && bytes[1] === 0xd8
            ? 'jpg'
            : bytes[0] === 0x52 && bytes[8] === 0x57
              ? 'webp'
              : null;
      if (!ext) return refuse('Only PNG, JPEG and WebP images can be uploaded.');
      if (bytes.length > MOCK_WEBSITE_LIMITS.imageMaxBytes) return refuse('That image is over 5 MB.');
      const id = Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
      const contentType = ext === 'png' ? 'image/png' : ext === 'jpg' ? 'image/jpeg' : 'image/webp';
      state().media.set(`${id}.${ext}`, { bytes, contentType, published: false });
      recordAudit(me, 'website.media.upload', `website:media:${id}`, { contentType, size: bytes.length });
      return HttpResponse.json(
        {
          id,
          url: `${API_BASE}/website/media/${id}.${ext}`,
          contentType,
          size: bytes.length,
          width: 1200,
          height: 630,
        },
        { status: 201 },
      );
    }),
  ),

  http.get(p('admin/website/media/:file'), ({ request, params }) =>
    guard(request, 'website.read', () => {
      const m = state().media.get(String(params.file));
      if (!m) return apiError(404, 'No such image.', 'WEBSITE_MEDIA_NOT_FOUND');
      return new HttpResponse(m.bytes.slice().buffer, { headers: { 'Content-Type': m.contentType } });
    }),
  ),

  http.get(
    p('admin/website/:key'),
    onDocument('website.read', (key) => HttpResponse.json(view(key))),
  ),

  http.put(
    p('admin/website/:key/draft'),
    onDocument('website.edit', async (key, me, request) => {
      const body = await readJson<{ content?: unknown; expectedRev?: unknown }>(request);
      if (!Number.isInteger(body.expectedRev)) return badRequest('expectedRev must be an integer number');
      if (stored(key).rev !== body.expectedRev) return conflict();
      const next = validated(key, body.content);
      if ('problems' in next) return invalid(next.problems);
      const before = stored(key).draft ?? live(key);
      const changed = changedFields(before, next.content);
      if (!changed.length) return HttpResponse.json(view(key));
      write(key, changedFields(live(key), next.content).length ? next.content : null, me);
      recordAudit(me, 'website.draft', `website:${key}`, { rev: stored(key).rev, changed });
      return HttpResponse.json(view(key));
    }),
  ),

  http.post(
    p('admin/website/:key/discard'),
    onDocument('website.edit', async (key, me, request) => {
      const body = await readJson<{ expectedRev?: unknown }>(request);
      if (stored(key).rev !== body.expectedRev) return conflict();
      if (!stored(key).draft) return apiError(409, 'There is no draft to discard.', 'WEBSITE_UNCHANGED');
      write(key, null, me);
      recordAudit(me, 'website.discard', `website:${key}`, { rev: stored(key).rev });
      return HttpResponse.json(view(key));
    }),
  ),

  http.post(
    p('admin/website/:key/publish'),
    onDocument('website.publish', async (key, me, request) => {
      const body = await readJson<{ expectedRev?: unknown; note?: unknown }>(request);
      const doc = stored(key);
      if (doc.rev !== body.expectedRev) return conflict();
      if (!doc.draft) return unchanged();
      const next = validated(key, doc.draft);
      if ('problems' in next) return invalid(next.problems);
      const changed = changedFields(live(key), next.content);
      if (!changed.length) return unchanged();
      const previousVersion = latest(key)?.version ?? 0;
      const version = release(key, next.content, me, { kind: 'publish', note: note(body.note), revertedFrom: null });
      recordAudit(me, 'website.publish', `website:${key}`, { version, previousVersion, changed });
      return HttpResponse.json({ document: view(key), refresh: refreshResult() });
    }),
  ),

  http.get(
    p('admin/website/:key/versions'),
    onDocument('website.read', (key, _me, request) => {
      const all = state()
        .versions.filter((v) => v.key === key)
        .sort((a, b) => b.version - a.version)
        .map(({ content: _content, ...rest }) => rest);
      return HttpResponse.json(paginate(all, new URL(request.url)));
    }),
  ),

  http.get(
    p('admin/website/:key/versions/:version'),
    onDocument('website.read', (key, _me, request) => {
      const n = Number(new URL(request.url).pathname.split('/').at(-1));
      if (n === 0)
        return HttpResponse.json({
          key,
          version: 0,
          kind: 'publish',
          note: null,
          revertedFrom: null,
          publishedByName: null,
          publishedAt: new Date(0).toISOString(),
          content: websiteDefaults()[key],
        });
      const v = state().versions.find((x) => x.key === key && x.version === n);
      return v
        ? HttpResponse.json(v)
        : apiError(404, 'No published version with that number.', 'WEBSITE_VERSION_NOT_FOUND');
    }),
  ),

  http.post(
    p('admin/website/:key/revert'),
    onDocument('website.publish', async (key, me, request) => {
      const body = await readJson<{ version?: unknown; expectedRev?: unknown; note?: unknown }>(request);
      const target = Number(body.version);
      const old = target === 0 ? null : state().versions.find((x) => x.key === key && x.version === target);
      if (target !== 0 && !old)
        return apiError(404, 'No published version with that number.', 'WEBSITE_VERSION_NOT_FOUND');
      if (stored(key).rev !== body.expectedRev) return conflict();
      const content = structuredClone(old?.content ?? websiteDefaults()[key]);
      const changed = changedFields(live(key), content);
      if (!changed.length) return apiError(409, 'That version is already what the website shows.', 'WEBSITE_UNCHANGED');
      const previousVersion = latest(key)?.version ?? 0;
      const version = release(key, content, me, { kind: 'revert', note: note(body.note), revertedFrom: target });
      recordAudit(me, 'website.revert', `website:${key}`, { version, previousVersion, from: target, changed });
      return HttpResponse.json({ document: view(key), refresh: refreshResult() });
    }),
  ),
];
