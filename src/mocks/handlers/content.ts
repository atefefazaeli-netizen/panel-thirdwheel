// ADMIN_API.md › Content: panel routes (read: admin or clinician; writes as noted) and the app's
// manifest / published routes. Rules come from ../content-domain (a port of the backend domain).
import { http, HttpResponse } from 'msw';
import type {
  ContentImportItemResult,
  ContentImportResult,
  ContentItem,
  ContentSummary,
  ContentVersion,
} from '@/features/content/api/types';
import { onlyList, type OnlyValue } from '@/features/content/api/types';
import type { Permission } from '@/lib/permissions';
import {
  approveDraft,
  checkRev,
  ContentRuleError,
  createItem,
  currentSnapshot,
  deleteItem,
  discardDraft,
  heldMatchOf,
  importDraft,
  limitReportRows,
  limitsOf,
  LIMITS_SPEC,
  requestChanges,
  restoreItem,
  rollbackTo,
  saveDraft,
  SEEDED_LABEL,
  setCategoryLookup,
  submitDraft,
  unpublishItem,
  type Actor,
  type StoredItem,
  type StoredVersion,
  type Transition,
} from '../content-domain';
import { db, recordAudit } from '../db';
import { emitMockEvent } from '../events';
import { guard, type MockActor } from '../session';
import { apiError, badRequest, nowIso, p, paginate, readJson } from '../utils';
import interestsData from '../data/content-interests.json';
import { categoryId, type StoredCategory } from '../data/content-categories';
import {
  ALL_WORLDS,
  categoryIdsOf,
  categoryNameProblem,
  scopeOf,
  type ExploreCategory,
} from '@/features/content/lib/categories';
import { TABS, type Tab } from '@/features/content/lib/entry';

// The server checks every `catalog.categories` link against the categories that exist.
setCategoryLookup(() => db().content.categories);

const actorOf = (me: MockActor): Actor => ({
  id: me.userId,
  email: me.email,
  name: me.name,
  permissions: me.permissions,
});
const str = (v: unknown) => (typeof v === 'string' && v ? v : null);

function summary(i: StoredItem): ContentSummary {
  const c = currentSnapshot(i)?.catalog;
  return {
    id: i.id,
    code: i.code,
    pillar: i.pillar,
    kind: i.kind,
    title: str(c?.title) ?? i.id,
    category: str(c?.category),
    type: str(c?.type),
    only: onlyList(c?.only)[0] ?? null,
    onlyAll: onlyList(c?.only),
    sub: str(c?.sub),
    order: typeof c?.order === 'number' ? c.order : null,
    liveVersion: i.liveVersion,
    draftState: i.draft?.state ?? null,
    retired: i.retired,
    rev: i.rev,
    needsReview: !!i.provenance?.needsReview.length,
    held: !!heldMatchOf(c),
    limitBlocks: i.draft ? limitsOf(i).issues.filter((x) => x.blocksApprove).length : 0,
    categories: categoryIdsOf(c),
    updatedAt: i.updatedAt,
  };
}

/** A category with its counts: items linked (draft or live), and live items the app can show. */
function categoryView(cat: StoredCategory): ExploreCategory {
  let itemCount = 0;
  let liveCount = 0;
  for (const i of db().content.items.values()) {
    if (categoryIdsOf(currentSnapshot(i)?.catalog).includes(cat.id)) itemCount += 1;
    if (!i.retired && i.live && categoryIdsOf(i.live.catalog).includes(cat.id)) liveCount += 1;
  }
  const { createdAt: _c, updatedAt: _u, ...rest } = cat;
  return { ...rest, itemCount, liveCount };
}
const categoryList = () =>
  [...db().content.categories.values()]
    .sort((a, b) => TABS.indexOf(a.tab) - TABS.indexOf(b.tab) || a.scope.localeCompare(b.scope) || a.order - b.order)
    .map(categoryView);

/** The API view: the stored item without the server-only revision field, plus computed fields. */
const view = ({ liveRevision: _r, ...rest }: StoredItem): ContentItem => ({
  ...rest,
  liveSeeded: rest.liveApprovedBy === 'workbook',
  liveApprovalLabel: rest.liveApprovedBy === 'workbook' ? SEEDED_LABEL : null,
  needsReview: !!rest.provenance?.needsReview.length,
  heldMatch: heldMatchOf(currentSnapshot(rest)?.catalog),
  limits: limitsOf(rest as StoredItem),
});

const versionView = ({ itemId: _i, snapshot: _s, ...v }: StoredVersion): ContentVersion => ({
  ...v,
  seeded: v.approvedBy === 'workbook',
  approvalLabel: v.approvedBy === 'workbook' ? SEEDED_LABEL : null,
});

function ruleError(e: unknown) {
  if (e instanceof ContentRuleError)
    return apiError(e.status, e.message, e.code, {
      ...(e.details ? { details: e.details } : {}),
      ...(e.issues ? { issues: e.issues } : {}),
    });
  throw e;
}

function find(id: string | readonly string[] | undefined) {
  return db().content.items.get(String(id));
}

/** Applies a transition: store it, log it, publish when live changed, audit the write. */
function commit(me: MockActor, action: string, t: Transition, meta: Record<string, unknown> = {}, bump = true) {
  const c = db().content;
  let item = t.item;
  if (t.publishes) {
    c.revision += 1;
    item = { ...item, liveRevision: c.revision };
    const title = str(item.live?.catalog.title) ?? item.id;
    emitMockEvent('content.published', {
      itemId: item.id,
      code: item.code,
      pillar: item.pillar,
      title,
      version: item.liveVersion,
      action: t.publishes,
      by: me.userId,
      at: item.updatedAt,
      retired: item.retired,
    });
  }
  // Every write bumps rev, like the server's conditional update (a new item starts at 0).
  if (bump) item = { ...item, rev: item.rev + 1 };
  c.items.set(item.id, item);
  c.changes.push({ ...t.change, itemId: item.id });
  if (t.version) c.versions.push(t.version);
  recordAudit(me, action, `content:${item.id}`, meta);
  return HttpResponse.json(view(item));
}

function step(
  request: Request,
  need: Permission,
  action: string,
  fn: (item: StoredItem, me: MockActor, body: Record<string, unknown>) => Transition,
  id: string,
) {
  return guard(request, need, async (me) => {
    const item = find(id);
    if (!item) return apiError(404, 'Content not found', 'CONTENT_NOT_FOUND');
    const body = await readJson(request);
    const query = new URL(request.url).searchParams.get('expectedRev');
    try {
      // Every panel write on an item carries the rev it last read (DELETE: ?expectedRev=).
      checkRev(item, request.method === 'DELETE' ? (query === null ? undefined : Number(query)) : body.expectedRev);
      const t = fn(item, me, body);
      const m = t.change.meta;
      return commit(me, action, t, {
        ...(m?.selfApproved ? { selfApproved: true } : {}),
        ...(m?.acknowledgedHeld ? { acknowledgedHeld: true } : {}),
        ...(m?.clearedReview ? { clearedReview: m.clearedReview } : {}),
      });
    } catch (e) {
      return ruleError(e);
    }
  });
}

const note = (b: Record<string, unknown>) => (typeof b.note === 'string' ? b.note : null);

/** Content images uploaded in the panel (owner, 1 Dec), by file name. */
const contentMedia = new Map<string, { bytes: Uint8Array; contentType: string }>();
const CONTENT_MEDIA_BASE = p('content/media').replace(/\/$/, '');

/** Checks and keeps one uploaded picture (the server's rules, by the bytes): the image, or why not. */
async function storeImage(
  file: FormDataEntryValue | null,
): Promise<
  | { message: string }
  | { id: string; path: string; url: string; contentType: string; size: number; width: number; height: number }
> {
  if (!file || typeof file === 'string' || typeof (file as Blob).arrayBuffer !== 'function')
    return { message: 'Choose an image file to upload.' };
  const bytes = new Uint8Array(await (file as Blob).arrayBuffer());
  const ext =
    bytes[0] === 0x89 && bytes[1] === 0x50
      ? 'png'
      : bytes[0] === 0xff && bytes[1] === 0xd8
        ? 'jpg'
        : bytes[0] === 0x52 && bytes[8] === 0x57
          ? 'webp'
          : null;
  if (!ext) return { message: 'Only PNG, JPEG and WebP images can be uploaded.' };
  if (bytes.length > 5 * 1024 * 1024) return { message: 'That image is over 5 MB.' };
  const id = Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
  const contentType = ext === 'png' ? 'image/png' : ext === 'jpg' ? 'image/jpeg' : 'image/webp';
  contentMedia.set(`${id}.${ext}`, { bytes, contentType });
  return {
    id,
    path: `content/media/${id}.${ext}`,
    url: `${CONTENT_MEDIA_BASE}/${id}.${ext}`,
    contentType,
    size: bytes.length,
    width: 1400,
    height: 1000,
  };
}

/**
 * QC 24 B4 (server qc24/admin-bulk): one bulk row per item, each through the single-item rules and
 * its own audit entry; a refused item never stops the rest.
 */
function bulkRows(
  me: MockActor,
  items: unknown,
  action: string,
  fn: (item: StoredItem, row: Record<string, unknown>) => Transition,
) {
  if (!Array.isArray(items) || items.length < 1 || items.length > 100)
    return apiError(400, 'items: 1 to 100 { id, expectedRev }', 'VALIDATION_FAILED');
  const seen = new Set<string>();
  const results = (items as Record<string, unknown>[]).map((row) => {
    const id = String(row.id ?? '');
    if (seen.has(id))
      return {
        id,
        ok: false,
        status: 400,
        code: 'DUPLICATE_ITEM',
        message: 'Listed twice: only the first one counts.',
      };
    seen.add(id);
    const item = find(id);
    if (!item) return { id, ok: false, status: 404, code: 'CONTENT_NOT_FOUND', message: 'No such content item.' };
    try {
      checkRev(item, row.expectedRev as number);
      const t = fn(item, row);
      const m = t.change.meta;
      commit(me, action, t, {
        ...(m?.selfApproved ? { selfApproved: true } : {}),
        ...(m?.acknowledgedHeld ? { acknowledgedHeld: true } : {}),
      });
      const saved = find(id)!;
      return { id, ok: true, rev: saved.rev, draftState: saved.draft?.state ?? null, liveVersion: saved.liveVersion };
    } catch (e) {
      if (!(e instanceof ContentRuleError)) throw e;
      return {
        id,
        ok: false,
        status: e.status,
        code: e.code,
        message: e.message,
        ...(e.details ? { details: e.details } : {}),
      };
    }
  });
  const done = results.filter((r) => r.ok).length;
  return HttpResponse.json({ results, done, refused: results.length - done });
}

export const contentHandlers = [
  http.post(p('admin/content/media'), ({ request }) =>
    guard(request, 'content.edit', async () => {
      const form = await request.formData().catch(() => null);
      // QC 24 B5 (server qc24/admin-bulk): up to 10 as `files`, one row each, a refused one never stops the rest.
      const many = form?.getAll('files') ?? [];
      if (many.length) {
        if (many.length > 10) return apiError(400, 'Too many files', 'LIMIT_FILE_COUNT');
        const items = [];
        for (const f of many) {
          const name = typeof f === 'string' ? '' : (f as File).name;
          const one = await storeImage(f);
          if ('message' in one) items.push({ name, ok: false, code: 'CONTENT_IMAGE_REFUSED', message: one.message });
          else items.push({ name, ok: true, ...one });
        }
        return HttpResponse.json({ items }, { status: 201 });
      }
      const one = await storeImage(form?.get('file') ?? null);
      if ('message' in one) return apiError(422, one.message, 'CONTENT_IMAGE_REFUSED');
      return HttpResponse.json(one, { status: 201 });
    }),
  ),
  http.get(p('admin/content/media/:file'), ({ request, params }) =>
    guard(request, 'content.read', () => {
      const m = contentMedia.get(String(params.file));
      if (!m) return apiError(404, 'No such image.', 'CONTENT_MEDIA_NOT_FOUND');
      return new HttpResponse(m.bytes.slice().buffer, { headers: { 'Content-Type': m.contentType } });
    }),
  ),
  http.get(p('admin/content'), ({ request }) =>
    guard(request, 'content.read', () => {
      const url = new URL(request.url);
      const q = url.searchParams;
      const term = (q.get('q') ?? '').trim().toLowerCase().slice(0, 80);
      const state = q.get('state');
      const rows = [...db().content.items.values()]
        .filter((i) => {
          const s = summary(i);
          if (q.get('pillar') && i.pillar !== q.get('pillar')) return false;
          if (q.get('category') && s.category !== q.get('category')) return false;
          if (q.get('type') && s.type !== q.get('type')) return false;
          if (q.get('only') && !(s.onlyAll ?? []).includes(q.get('only') as OnlyValue)) return false;
          if (q.get('sub') && s.sub !== q.get('sub')) return false;
          if (q.get('categoryId') && !s.categories?.includes(q.get('categoryId')!)) return false;
          if (q.get('needsReview') && String(s.needsReview) !== q.get('needsReview')) return false;
          if (state === 'retired' && !i.retired) return false;
          if (state === 'live' && (i.retired || i.liveVersion === 0)) return false;
          if (state && state !== 'retired' && state !== 'live' && (i.retired || i.draft?.state !== state)) return false;
          if (
            term &&
            !(
              s.title.toLowerCase().includes(term) ||
              i.id.includes(term) ||
              (i.code ?? '').toLowerCase().includes(term)
            )
          )
            return false;
          return true;
        })
        .sort(
          (a, b) =>
            a.pillar.localeCompare(b.pillar) || (a.code ?? '').localeCompare(b.code ?? '') || a.id.localeCompare(b.id),
        )
        .map(summary);
      return HttpResponse.json(paginate(rows, url));
    }),
  ),

  // Explore categories (owner, 7 Dec), requested of the server: the mock stands in until it ships.
  http.get(p('admin/content/categories'), ({ request }) =>
    guard(request, 'content.read', () => HttpResponse.json({ items: categoryList() })),
  ),
  http.post(p('admin/content/categories'), ({ request }) =>
    guard(request, 'content.edit', async (me) => {
      const body = await readJson<{ tab?: unknown; scope?: unknown; name?: unknown }>(request);
      const tab = TABS.find((t) => t === body.tab);
      if (!tab)
        return badRequest('This category is not valid.', 'INVALID_CATEGORY', {
          details: ['tab: one of quiz, play, do'],
        });
      const scope = typeof body.scope === 'string' ? body.scope : '';
      if (!scopeOf(tab, scope))
        return badRequest('This category is not valid.', 'INVALID_CATEGORY', {
          details: [`scope: a ${tab} world or "${ALL_WORLDS}"`],
        });
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      const all = categoryList();
      const problem = categoryNameProblem(name, tab, scope, all);
      if (problem)
        return problem.includes('already has')
          ? apiError(409, problem, 'CATEGORY_NAME_TAKEN')
          : badRequest('This category is not valid.', 'INVALID_CATEGORY', { details: [`name: ${problem}`] });
      const at = nowIso();
      // Like the server: 1, 2, 3… within the tab and scope; a new one goes last.
      const order = all.filter((c) => c.tab === tab && c.scope === scope).length + 1;
      const cat: StoredCategory = {
        id: categoryId(),
        tab,
        scope,
        name,
        order,
        active: true,
        createdAt: at,
        updatedAt: at,
      };
      db().content.categories.set(cat.id, cat);
      recordAudit(me, 'content.category_create', `category:${cat.id}`, { tab, scope, name });
      return HttpResponse.json(categoryView(cat), { status: 201 });
    }),
  ),
  http.put(p('admin/content/categories/order'), ({ request }) =>
    guard(request, 'content.edit', async (me) => {
      const body = await readJson<{ tab?: unknown; scope?: unknown; ids?: unknown }>(request);
      const tab = TABS.find((t) => t === body.tab) as Tab | undefined;
      const scope = typeof body.scope === 'string' ? body.scope : '';
      const mine = [...db().content.categories.values()].filter((c) => c.tab === tab && c.scope === scope);
      const ids = Array.isArray(body.ids) ? body.ids.map(String) : [];
      if (
        !tab ||
        ids.length !== mine.length ||
        new Set(ids).size !== ids.length ||
        !mine.every((c) => ids.includes(c.id))
      )
        return badRequest('This category order is not valid.', 'INVALID_CATEGORY', {
          details: ['ids: every category of this tab and scope, once each'],
        });
      const at = nowIso();
      ids.forEach((id, i) => {
        const c = db().content.categories.get(id)!;
        db().content.categories.set(id, { ...c, order: i + 1, updatedAt: at });
      });
      recordAudit(me, 'content.category_order', `categories:${tab}:${scope}`, { ids });
      // Like the server (content-categories.service reorder): only this tab and scope, in the new order.
      return HttpResponse.json({ items: categoryList().filter((c) => c.tab === tab && c.scope === scope) });
    }),
  ),
  http.patch(p('admin/content/categories/:id'), ({ request, params }) =>
    guard(request, 'content.edit', async (me) => {
      const cat = db().content.categories.get(String(params.id));
      if (!cat) return apiError(404, 'No such category.', 'CATEGORY_NOT_FOUND');
      const body = await readJson<{ name?: unknown; active?: unknown }>(request);
      const next = { ...cat, updatedAt: nowIso() };
      if (body.name !== undefined) {
        const name = typeof body.name === 'string' ? body.name.trim() : '';
        const problem = categoryNameProblem(name, cat.tab, cat.scope, categoryList(), cat.id);
        if (problem)
          return problem.includes('already has')
            ? apiError(409, problem, 'CATEGORY_NAME_TAKEN')
            : badRequest('This category is not valid.', 'INVALID_CATEGORY', { details: [`name: ${problem}`] });
        next.name = name;
      }
      if (body.active !== undefined) {
        if (typeof body.active !== 'boolean')
          return badRequest('This category is not valid.', 'INVALID_CATEGORY', { details: ['active: true or false'] });
        next.active = body.active;
      }
      db().content.categories.set(cat.id, next);
      recordAudit(me, 'content.category_update', `category:${cat.id}`, {
        ...(body.name !== undefined ? { name: next.name } : {}),
        ...(body.active !== undefined ? { active: next.active } : {}),
      });
      return HttpResponse.json(categoryView(next));
    }),
  ),
  http.delete(p('admin/content/categories/:id'), ({ request, params }) =>
    guard(request, 'content.edit', (me) => {
      const cat = db().content.categories.get(String(params.id));
      if (!cat) return apiError(404, 'No such category.', 'CATEGORY_NOT_FOUND');
      const { itemCount } = categoryView(cat);
      if (itemCount)
        return apiError(
          409,
          `“${cat.name}” has ${itemCount} item${itemCount === 1 ? '' : 's'}: remove them from it first, or switch it off.`,
          'CATEGORY_NOT_EMPTY',
        );
      db().content.categories.delete(cat.id);
      const rest = [...db().content.categories.values()]
        .filter((c) => c.tab === cat.tab && c.scope === cat.scope)
        .sort((a, b) => a.order - b.order);
      rest.forEach((c, i) => db().content.categories.set(c.id, { ...c, order: i + 1 }));
      recordAudit(me, 'content.category_delete', `category:${cat.id}`, { name: cat.name });
      return new HttpResponse(null, { status: 204 });
    }),
  ),

  http.get(p('admin/content/facets'), ({ request }) =>
    guard(request, 'content.read', () => {
      const rows = [...db().content.items.values()].map(summary);
      const set = (k: 'category' | 'type' | 'kind') =>
        [...new Set(rows.map((r) => r[k]).filter((x): x is string => !!x))].sort();
      return HttpResponse.json({ categories: set('category'), types: set('type'), kinds: set('kind') });
    }),
  ),

  // Requested of the server (2 Dec): the app's onboarding interests. The fixture stands in for it.
  http.get(p('admin/content/interests'), ({ request }) =>
    guard(request, 'content.read', () => HttpResponse.json(interestsData)),
  ),
  http.get(p('admin/content/limits'), ({ request }) =>
    guard(request, 'content.read', () => HttpResponse.json(LIMITS_SPEC)),
  ),

  http.get(p('admin/content/limits/report'), ({ request }) =>
    guard(request, 'content.read', () =>
      HttpResponse.json({ version: LIMITS_SPEC.version, items: limitReportRows(db().content.items.values()) }),
    ),
  ),

  http.post(p('admin/content/import'), ({ request }) =>
    guard(request, 'content.edit', async (me) => {
      const body = await readJson<{ items?: unknown; note?: string; dryRun?: boolean }>(request);
      if (!Array.isArray(body.items)) return badRequest('items must be an array');
      if (body.items.length > 200) return apiError(400, 'At most 200 items in one import.', 'INVALID_CONTENT');
      const dryRun = body.dryRun === true;
      const out: ContentImportResult = { created: [], updated: [], rejected: [], results: [], dryRun };
      const results: ContentImportItemResult[] = [];
      const reject = (id: string, reason: string, details?: string[], code?: string) => {
        out.rejected.push({ id, reason: details?.length ? `${reason} ${details.join('; ')}` : reason });
        results.push({
          id,
          status: 'rejected',
          reason,
          ...(details?.length ? { details } : {}),
          ...(code ? { code } : {}),
        });
      };
      const seen = new Set<string>();
      const c = db().content;
      for (const input of body.items as Record<string, unknown>[]) {
        if (!input || typeof input !== 'object' || Array.isArray(input)) {
          reject('', 'Not an item');
          continue;
        }
        const askedId = typeof input.id === 'string' ? input.id : '';
        const code = typeof input.code === 'string' && input.code ? input.code : null;
        // Server, 2 Dec: an item whose code matches updates that item, whatever its id.
        const byCode = code && !c.items.has(askedId) ? [...c.items.values()].find((x) => x.code === code) : undefined;
        const id = byCode?.id ?? askedId;
        if (seen.has(id)) {
          reject(id, 'Listed twice in this import');
          continue;
        }
        if (code && seen.has(`code:${code}`)) {
          reject(id, `Listed twice in this import (code ${code})`);
          continue;
        }
        seen.add(id);
        if (code) seen.add(`code:${code}`);
        try {
          const existing = c.items.get(id) ?? null;
          if (byCode) input.id = id;
          // QC 24 B7 (server qc24/admin-bulk): `replace` unpublishes a live item of another tab or type first.
          const moves = !!existing && (existing.pillar !== input.pillar || existing.kind !== input.kind);
          const live = !!existing && !!existing.live && existing.liveVersion > 0 && !existing.retired;
          let unpublished: Transition | null = null;
          if (input.replace === true && moves && live) {
            if (!me.permissions.includes('content.unpublish'))
              throw new ContentRuleError(
                'PILLAR_MISMATCH',
                `Replacing ${existing.id} unpublishes the live ${existing.pillar} ${existing.kind}: that needs the content.unpublish permission.`,
                409,
              );
            unpublished = unpublishItem(existing, actorOf(me), nowIso());
          }
          const t = importDraft(
            unpublished?.item ?? existing,
            input as Parameters<typeof importDraft>[1],
            body.note,
            actorOf(me),
            nowIso(),
            'panel',
          );
          const limits = limitsOf(t.item)
            .issues.filter((x) => x.severity === 'error' && x.blocksApprove)
            .map((x) => `${x.field}: ${x.message}`);
          const held = heldMatchOf(t.item.draft?.snapshot.catalog)?.reasons.map(
            (r) => `${r.field} matches held ${r.held.type} "${r.held.item}" (${r.held.why})`,
          );
          if (!dryRun) {
            if (unpublished) {
              c.revision += 1;
              c.changes.push({ ...unpublished.change, itemId: id });
              recordAudit(me, 'content.unpublish', `content:${id}`, {
                version: existing!.liveVersion,
                replacedOnImport: true,
              });
            }
            c.items.set(id, {
              ...t.item,
              rev: existing ? existing.rev + 1 : 0,
              ...(unpublished ? { liveRevision: c.revision } : {}),
            });
            c.changes.push({ ...t.change, itemId: id });
          }
          (existing ? out.updated : out.created).push(id);
          results.push({
            id,
            status: existing ? 'updated' : 'created',
            ...(existing ? { replacedDraft: existing.draft?.state ?? null } : {}),
            ...(byCode ? { matchedCode: code!, askedId } : {}),
            ...(t.movedFrom ? { movedFrom: t.movedFrom } : {}),
            ...(unpublished ? { replacedLive: existing!.liveVersion } : {}),
            ...(held ? { held } : {}),
            ...(limits.length ? { limits } : {}),
          });
        } catch (e) {
          if (!(e instanceof ContentRuleError)) throw e;
          reject(id, e.message, e.details, e.code);
        }
      }
      out.results = results;
      if (!dryRun)
        recordAudit(me, 'content.import', 'content:import', {
          created: out.created.length,
          updated: out.updated.length,
          rejected: out.rejected.length,
          source: 'panel',
        });
      return HttpResponse.json(out);
    }),
  ),

  http.post(p('admin/content/bulk-submit'), ({ request }) =>
    guard(request, 'content.submit', async (me) => {
      const body = await readJson<{ items?: unknown; note?: string }>(request);
      return bulkRows(me, body.items, 'content.submit', (i) =>
        submitDraft(i, body.note ?? null, actorOf(me), nowIso()),
      );
    }),
  ),
  http.post(p('admin/content/bulk-approve'), ({ request }) =>
    guard(request, 'content.approve', async (me) => {
      const body = await readJson<{ items?: unknown; note?: string }>(request);
      return bulkRows(me, body.items, 'content.approve', (i, row) =>
        approveDraft(i, body.note ?? null, actorOf(me), nowIso(), row.acknowledgeHeld === true),
      );
    }),
  ),
  // QC 24 B6: save (with a snapshot), submit and approve in one call; held content is refused.
  http.post(p('admin/content/:id/publish'), ({ request, params }) =>
    guard(request, 'content.approve', async (me) => {
      if (!['content.edit', 'content.submit'].every((x) => me.permissions.includes(x as Permission)))
        return apiError(403, 'Missing permission', 'PERMISSION_REQUIRED');
      const item = find(params.id);
      if (!item) return apiError(404, 'Content not found', 'CONTENT_NOT_FOUND');
      const body = await readJson<{ snapshot?: unknown; expectedRev?: number; note?: string }>(request);
      try {
        checkRev(item, body.expectedRev);
        const a = actorOf(me);
        const steps: [string, Transition][] = [];
        let cur = item;
        const push = (action: string, t: Transition) => {
          steps.push([action, t]);
          cur = { ...t.item, rev: cur.rev + 1 };
        };
        if (body.snapshot !== undefined) push('content.draft.save', saveDraft(cur, body.snapshot, a, nowIso()));
        if (!cur.draft) throw new ContentRuleError('NO_DRAFT', 'There is no draft to publish.', 409);
        if (cur.draft.state !== 'in_review') push('content.submit', submitDraft(cur, null, a, nowIso()));
        const held = heldMatchOf(cur.draft?.snapshot.catalog);
        if (held)
          throw new ContentRuleError(
            'HELD_CONTENT',
            'This draft matches content the workbook holds back, so it can’t be published in one step. Submit it, then approve it with the held-content confirmation.',
            409,
          );
        push('content.approve', approveDraft(cur, body.note ?? null, a, nowIso(), false));
        let res: Response | null = null;
        for (const [action, t] of steps)
          res = commit(me, action, { ...t, item: { ...t.item, rev: find(item.id)!.rev } });
        return res!;
      } catch (e) {
        return ruleError(e);
      }
    }),
  ),

  http.get(p('admin/content/:id'), ({ request, params }) =>
    guard(request, 'content.read', () => {
      const item = find(params.id);
      return item ? HttpResponse.json(view(item)) : apiError(404, 'Content not found', 'CONTENT_NOT_FOUND');
    }),
  ),

  http.post(p('admin/content'), ({ request }) =>
    guard(request, 'content.edit', async (me) => {
      const body = await readJson<{
        id?: string;
        code?: string | null;
        pillar?: string;
        kind?: string;
        snapshot?: unknown;
      }>(request);
      if (body.id && find(body.id)) return apiError(409, `${body.id} exists already.`, 'CONTENT_EXISTS');
      try {
        const t = createItem(
          {
            id: body.id ?? '',
            code: body.code ?? null,
            pillar: body.pillar as StoredItem['pillar'],
            kind: body.kind ?? '',
            snapshot: body.snapshot,
          },
          actorOf(me),
          nowIso(),
        );
        const res = commit(me, 'content.create', t, {}, false);
        return new HttpResponse(res.body, { status: 201, headers: res.headers });
      } catch (e) {
        return ruleError(e);
      }
    }),
  ),

  // Server `561eda46` (7 Dec): delete a record that isn't live. 204; 409 CONTENT_LIVE when it
  // is live (unpublish first). The change log and versions stay; the id is free again at once.
  http.delete(p('admin/content/:id'), ({ request, params }) =>
    guard(request, 'content.delete', (me) => {
      const item = find(params.id);
      if (!item) return apiError(404, 'Content not found', 'CONTENT_NOT_FOUND');
      const q = new URL(request.url).searchParams.get('expectedRev');
      let t: ReturnType<typeof deleteItem>;
      try {
        checkRev(item, q === null ? undefined : Number(q));
        t = deleteItem(item, actorOf(me), nowIso());
      } catch (e) {
        return ruleError(e);
      }
      db().content.items.delete(item.id);
      db().content.changes.push({ ...t.change, itemId: item.id });
      recordAudit(me, 'content.delete', `content:${item.id}`, {
        code: item.code,
        pillar: item.pillar,
        kind: item.kind,
        liveVersion: item.liveVersion,
        retired: item.retired,
        ...(item.draft ? { draftState: item.draft.state } : {}),
      });
      return new HttpResponse(null, { status: 204 });
    }),
  ),

  http.put(p('admin/content/:id/draft'), ({ request, params }) =>
    step(
      request,
      'content.edit',
      'content.draft.save',
      (i, me, b) => saveDraft(i, b.snapshot, actorOf(me), nowIso()),
      String(params.id),
    ),
  ),
  http.delete(p('admin/content/:id/draft'), ({ request, params }) =>
    step(
      request,
      'content.edit',
      'content.draft.discard',
      (i, me) => discardDraft(i, actorOf(me), nowIso()),
      String(params.id),
    ),
  ),
  http.post(p('admin/content/:id/submit'), ({ request, params }) =>
    step(
      request,
      'content.submit',
      'content.submit',
      (i, me, b) => submitDraft(i, note(b), actorOf(me), nowIso()),
      String(params.id),
    ),
  ),
  http.post(p('admin/content/:id/approve'), ({ request, params }) =>
    step(
      request,
      'content.approve',
      'content.approve',
      (i, me, b) => approveDraft(i, note(b), actorOf(me), nowIso(), b.acknowledgeHeld === true),
      String(params.id),
    ),
  ),
  http.post(p('admin/content/:id/request-changes'), ({ request, params }) =>
    step(
      request,
      'content.approve',
      'content.request_changes',
      (i, me, b) => requestChanges(i, note(b), actorOf(me), nowIso()),
      String(params.id),
    ),
  ),
  http.post(p('admin/content/:id/unpublish'), ({ request, params }) =>
    step(
      request,
      'content.unpublish',
      'content.unpublish',
      (i, me) => unpublishItem(i, actorOf(me), nowIso()),
      String(params.id),
    ),
  ),
  http.post(p('admin/content/:id/restore'), ({ request, params }) =>
    step(
      request,
      'content.unpublish',
      'content.restore',
      (i, me) => restoreItem(i, actorOf(me), nowIso()),
      String(params.id),
    ),
  ),

  http.get(p('admin/content/:id/versions'), ({ request, params }) =>
    guard(request, 'content.read', () => {
      if (!find(params.id)) return apiError(404, 'Content not found', 'CONTENT_NOT_FOUND');
      const rows = db()
        .content.versions.filter((v) => v.itemId === params.id)
        .sort((a, b) => b.version - a.version)
        .map(versionView);
      return HttpResponse.json(rows);
    }),
  ),

  http.get(p('admin/content/:id/versions/:version'), ({ request, params }) =>
    guard(request, 'content.read', () => {
      const v = db().content.versions.find((x) => x.itemId === params.id && x.version === Number(params.version));
      if (!v) return apiError(404, 'No such version.', 'VERSION_NOT_FOUND');
      return HttpResponse.json({ ...versionView(v), snapshot: v.snapshot });
    }),
  ),

  http.post(p('admin/content/:id/rollback'), ({ request, params }) =>
    step(
      request,
      'content.unpublish',
      'content.rollback',
      (i, me, b) => {
        const target = db().content.versions.find((x) => x.itemId === i.id && x.version === Number(b.version));
        if (!target) throw new ContentRuleError('VERSION_NOT_FOUND', 'No such version.', 404);
        return rollbackTo(i, target, note(b), actorOf(me), nowIso());
      },
      String(params.id),
    ),
  ),

  http.get(p('admin/content/:id/changes'), ({ request, params }) =>
    guard(request, 'content.read', () => {
      if (!find(params.id)) return apiError(404, 'Content not found', 'CONTENT_NOT_FOUND');
      const rows = db()
        .content.changes.filter((c) => c.itemId === params.id)
        .map(({ itemId: _i, ...c }) => c)
        .sort((a, b) => b.at.localeCompare(a.at));
      return HttpResponse.json(paginate(rows, new URL(request.url)));
    }),
  ),

  // App routes (the panel does not call them; here so the mock covers the whole contract).
  http.get(p('content/manifest'), ({ request }) =>
    guard(request, 'session', () => HttpResponse.json({ revision: db().content.revision, updatedAt: nowIso() })),
  ),
  http.get(p('content/published'), ({ request }) =>
    guard(request, 'session', () => {
      const since = Number(new URL(request.url).searchParams.get('since') ?? 0);
      const changed = [...db().content.items.values()].filter((i) => i.liveRevision > since);
      const items = changed
        .filter((i) => i.live && !i.retired)
        .map((i) => ({
          id: i.id,
          code: i.code,
          pillar: i.pillar,
          kind: i.kind,
          version: i.liveVersion,
          catalog: i.live!.catalog,
          body: i.live!.body,
          publishedAt: i.livePublishedAt ?? i.updatedAt,
        }));
      return HttpResponse.json({
        revision: db().content.revision,
        items,
        retired: changed.filter((i) => i.retired).map((i) => i.id),
      });
    }),
  ),
];
