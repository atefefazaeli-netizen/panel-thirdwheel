import { zodResolver } from '@hookform/resolvers/zod';
import {
  CheckCircle2Icon,
  FileUpIcon,
  ImageIcon,
  InfoIcon,
  SearchCheckIcon,
  ShieldAlertIcon,
  UploadIcon,
  XCircleIcon,
} from 'lucide-react';
import * as React from 'react';
import { useForm } from 'react-hook-form';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { z } from 'zod';
import { FormFieldTextarea, JsonEditor, PageHeader, RequirePermission, StatusBadge } from '@/components/shared';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Form } from '@/components/ui/form';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { errorMessage } from '@/lib/api';
import { parseJson } from '@/lib/json';
import { useCan } from '@/stores/session';
import { contentApi, UPLOAD_MAX_FILES } from '../api/content-api';
import {
  contentKeys,
  useCategories,
  useCodeMatches,
  useContentInterests,
  useContentLimits,
  useImportCheck,
  useImportContent,
  useUploadContentImage,
} from '../api/queries';
import type { ContentImportItem, ContentImportItemResult, ContentImportResult } from '../api/types';
import { findCategory, lineOf, type ExploreCategory } from '../lib/categories';
import { CONTENT_IMAGE, photoPath } from '../lib/content-image';
import { decide, DECISION_LABEL, isUnchanged, type ImportDecision } from '../lib/import-plan';
import { uploadFiles } from '../lib/bulk';
import { KIND_LABEL, PILLAR_LABEL, STATE_LABEL } from '../lib/labels';
import { isDroppedAdviceLine } from '../lib/limits';
import { SAMPLE_TEST_ITEMS } from '../samples/test-items';
import { parseImport, type ImportRow } from '../schemas/import';

const EXAMPLE = JSON.stringify(
  [
    {
      id: 'my-perfect-day',
      code: 'Q-2-01',
      pillar: 'quiz',
      kind: 'type-quiz',
      catalog: {
        title: 'My perfect day',
        meta: 'Under 5 min · Two phones',
        where: ['anywhere', 'home'],
        category: 'know-me',
        minutes: 5,
      },
      body: {
        deck: { type: 'V-TX', questions: [{ q: 'What would make a perfect day for you?' }] },
        howYouPlay: 'Two phones',
      },
    },
  ],
  null,
  2,
);

const noteSchema = z.object({ note: z.string().trim().max(500) });

export function ContentImportPage() {
  return (
    <RequirePermission perm="content.edit" what="content import">
      <ImportScreen />
    </RequirePermission>
  );
}

function ImportScreen() {
  const [text, setText] = React.useState('');
  const [result, setResult] = React.useState<ContentImportResult | null>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const imageRef = React.useRef<HTMLInputElement>(null);
  const run = useImportContent();
  const check = useImportCheck();
  const upload = useUploadContentImage();
  const [progress, setProgress] = React.useState<string | null>(null);
  const [noPicture, setNoPicture] = React.useState<string[]>([]);
  const limits = useContentLimits();
  const interests = useContentInterests();
  const cats = useCategories();
  const qc = useQueryClient();
  /** Pictures chosen with the file, by lowercase file name ("war-q08.png"). */
  const [images, setImages] = React.useState<Map<string, File>>(new Map());
  /** Rows whose existing draft the person chose to replace. */
  const [overwrite, setOverwrite] = React.useState<Set<number>>(new Set());
  /** QC 24 B7: rows whose live item (of another tab or type) the person chose to replace. */
  const [replaceLive, setReplaceLive] = React.useState<Set<number>>(new Set());
  const canUnpublish = useCan('content.unpublish');
  const [busy, setBusy] = React.useState(false);
  /**
   * The server's dry run for the current text (validation, existing ids, held list), plus which
   * existing items the entry wouldn't change. Nothing written.
   */
  const [checked, setChecked] = React.useState<{
    text: string;
    byIndex: ContentImportItemResult[];
    unchanged: Set<number>;
  } | null>(null);
  const form = useForm<z.infer<typeof noteSchema>>({ resolver: zodResolver(noteSchema), defaultValues: { note: '' } });

  const parsed = React.useMemo(() => {
    if (!text.trim()) return null;
    const json = parseJson(text);
    return json.ok
      ? parseImport(json.value, { spec: limits.data, interests: interests.data, categories: cats.data })
      : null;
  }, [text, limits.data, interests.data, cats.data]);
  const pack = parsed?.ok ? parsed.dataEntry : undefined;
  const blocking = pack?.blocking ?? [];
  const newCategories = (pack?.categoryList ?? []).filter((l) => !findCategory(cats.data ?? [], l));
  const rows: ImportRow[] = parsed?.ok ? parsed.rows : [];
  const valid = rows.filter((r) => r.item);
  // Owner, 2 Dec: an item whose code already exists updates that item (its id), never a duplicate.
  const matches = useCodeMatches(valid.map((r) => r.code).filter((c): c is string => !!c));
  const existingId = (r: ImportRow) => (r.code ? matches.data?.[r.code] : undefined);
  /** The item as sent: its id, and its category lines as ids (those that exist yet). */
  const outgoing = (r: ImportRow, list: readonly ExploreCategory[] = cats.data ?? []): ContentImportItem => {
    const item = { ...r.item!, id: existingId(r) ?? r.item!.id };
    if (!r.categoryLines?.length) return item;
    const ids = r.categoryLines.map((l) => findCategory(list, l)?.id).filter((x): x is string => !!x);
    return ids.length ? { ...item, catalog: { ...item.catalog, categories: ids } } : item;
  };
  /**
   * Owner, 7 Dec: the pack's category_list goes in first, in the order given. Creates the missing ones,
   * then puts each tab and world in the list's order (categories not in the list keep their place after).
   */
  const loadCategories = async (): Promise<readonly ExploreCategory[]> => {
    const list = pack?.categoryList ?? [];
    if (!list.length) return cats.data ?? [];
    let now = (await contentApi.categories()).items;
    for (const l of list)
      if (!findCategory(now, l))
        now = [...now, await contentApi.createCategory({ tab: l.tab, scope: l.scope, name: l.name })];
    for (const key of new Set(list.map((l) => `${l.tab}|${l.scope}`))) {
      const [tab, scope] = key.split('|') as [ExploreCategory['tab'], string];
      const inScope = now.filter((c) => c.tab === tab && c.scope === scope).sort((a, b) => a.order - b.order);
      const listed = list.filter((l) => l.tab === tab && l.scope === scope).map((l) => findCategory(now, l)!.id);
      const ids = [...listed, ...inScope.map((c) => c.id).filter((id) => !listed.includes(id))];
      // The server answers with this tab and scope only: keep the others.
      if (ids.join() !== inScope.map((c) => c.id).join()) {
        const ordered = (await contentApi.orderCategories(tab, scope, ids)).items;
        now = [...now.filter((c) => !(c.tab === tab && c.scope === scope)), ...ordered];
      }
    }
    void qc.invalidateQueries({ queryKey: contentKeys.categories() });
    return now;
  };
  const imageFor = (r: ImportRow) => (r.image ? images.get(r.image.toLowerCase()) : undefined);
  const server = checked && checked.text === text ? checked.byIndex : null;
  const decisionOf = (r: ImportRow): ImportDecision => {
    const at = valid.indexOf(r);
    return decide(server?.[at], {
      unchanged: !!checked?.unchanged.has(at),
      overwrite: overwrite.has(r.index),
      replace: replaceLive.has(r.index),
    });
  };
  const going = server ? valid.filter((r) => decisionOf(r).send) : [];

  const runCheck = async () => {
    try {
      // QC 24 B7: the check asks with `replace`, so a live item of another type says what replacing
      // it would do (`replacedLive`); the import sends `replace` only for the rows ticked.
      const items = valid.map((r) => ({ ...outgoing(r), ...(canUnpublish ? { replace: true } : {}) }));
      const r = await check.mutateAsync(items);
      // An existing item the entry wouldn't change is skipped (the same file twice changes nothing).
      const unchanged = new Set<number>();
      await Promise.all(
        r.results.map(async (res, i) => {
          // A move to another tab or type is a change even when every field reads the same.
          if (res.status !== 'updated' || res.movedFrom) return;
          try {
            if (isUnchanged(items[i]!, await contentApi.get(res.id, { waitOnRateLimit: true }), !!imageFor(valid[i]!)))
              unchanged.add(i);
          } catch {
            // Can't read it: treat it as changed, so nothing is skipped silently.
          }
        }),
      );
      setChecked({ text, byIndex: r.results, unchanged });
      setOverwrite(new Set());
      setReplaceLive(new Set());
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const onImages = (files: FileList | null) => {
    const next = new Map(images);
    const refused: string[] = [];
    for (const f of Array.from(files ?? [])) {
      if (!(CONTENT_IMAGE.types as readonly string[]).includes(f.type) || f.size > CONTENT_IMAGE.maxBytes)
        refused.push(f.name);
      else next.set(f.name.toLowerCase(), f);
    }
    if (refused.length) toast.error(`Not added (PNG, JPEG or WebP up to 5 MB): ${refused.join(', ')}`);
    setImages(next);
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error('That file is over 5 MB.');
      return;
    }
    setText(await file.text());
    setResult(null);
    setChecked(null);
  };

  const submit = form.handleSubmit(async ({ note }) => {
    setBusy(true);
    try {
      const list = await loadCategories();
      // Pictures go up only now, for the items that are imported. QC 24 B5: up to 10 in one request
      // (the server takes 30 requests a minute); an older server takes them one at a time.
      const noImage: string[] = [];
      const items: ContentImportItem[] = [];
      const files = going.map(imageFor).filter((f): f is File => !!f);
      if (files.length) setProgress(`Uploading pictures: 0 of ${new Set(files).size}…`);
      const uploaded = await uploadFiles(files, {
        max: UPLOAD_MAX_FILES,
        many: (part) => contentApi.uploadImages(part),
        one: (f) => upload.mutateAsync(f),
        onProgress: (done, total) => setProgress(`Uploading pictures: ${done} of ${total}…`),
      });
      for (const r of going) {
        const out = outgoing(r, list);
        const item = replaceLive.has(r.index) ? { ...out, replace: true } : out;
        const file = imageFor(r);
        if (!file) {
          items.push(item);
          continue;
        }
        const image = uploaded.get(file);
        const photo = image ? photoPath(image) : '';
        if (!photo) noImage.push(r.code ?? r.id);
        items.push(photo ? { ...item, catalog: { ...item.catalog, photo } } : item);
      }
      setProgress('Importing…');
      setNoPicture(noImage);
      const r = await run.mutateAsync({ items, note: note || undefined });
      setResult(r);
      setChecked(null);
      toast.success(`Imported: ${r.created.length} new, ${r.updated.length} updated, ${r.rejected.length} rejected`);
      if (noImage.length) toast.error(`Imported without its picture (upload failed): ${noImage.join(', ')}`);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
      setProgress(null);
    }
  });

  return (
    <>
      <PageHeader
        title="Import content"
        description="Upload the content team’s data-entry file (with its pictures) or a JSON list of items. Check it against the server, then import: every item lands as a draft in review, never live. The panel does not read spreadsheets."
      />
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>1. JSON</CardTitle>
            <CardDescription>An array of items, or {'{ "items": [...] }'}. At most 200 items.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="flex flex-wrap gap-2">
              <input
                ref={fileRef}
                type="file"
                accept="application/json,.json"
                className="sr-only"
                aria-label="Upload a JSON file"
                onChange={(e) => void onFile(e.target.files?.[0])}
              />
              <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
                <FileUpIcon />
                Upload file
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => (setText(EXAMPLE), setResult(null))}>
                Paste an example
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => (setText(JSON.stringify(SAMPLE_TEST_ITEMS, null, 2)), setResult(null))}
              >
                Load the sample test items ({SAMPLE_TEST_ITEMS.length})
              </Button>
              <input
                ref={imageRef}
                type="file"
                multiple
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                aria-label="Choose the pictures"
                onChange={(e) => (onImages(e.target.files), (e.target.value = ''))}
              />
              <Button type="button" variant="outline" size="sm" onClick={() => imageRef.current?.click()}>
                <ImageIcon />
                Choose pictures{images.size ? ` (${images.size})` : ''}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              A data-entry file (“Thirdwheel_DataEntry_Batch1.json” and later batches) reads as it is. Choose its
              pictures too: each entry’s “image” is matched by file name (images/WAR-Q08.png → WAR-Q08.png) and uploaded
              with its item.
            </p>
            {parsed?.ok && parsed.dataEntry && parsed.dataEntry.fileNotes.length > 0 && (
              <Alert>
                <InfoIcon />
                <AlertTitle>Not imported from this file</AlertTitle>
                <AlertDescription>
                  <ul className="list-disc pl-4" aria-label="File notes">
                    {parsed.dataEntry.fileNotes.map((n) => (
                      <li key={n}>{n}</li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            )}
            {blocking.length > 0 && (
              <Alert variant="destructive">
                <XCircleIcon />
                <AlertTitle>The import stops here</AlertTitle>
                <AlertDescription>
                  <ul className="list-disc pl-4" aria-label="Import stops">
                    {blocking.map((b) => (
                      <li key={b}>{b}</li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            )}
            {(pack?.categoryList.length ?? 0) > 0 && blocking.length === 0 && (
              <Alert>
                <InfoIcon />
                <AlertTitle>Categories from the file</AlertTitle>
                <AlertDescription>
                  {pack!.categoryList.length} in category_list:{' '}
                  {newCategories.length
                    ? `${newCategories.length} new, created on Import in the order given (${newCategories
                        .slice(0, 3)
                        .map(lineOf)
                        .join('; ')}${newCategories.length > 3 ? '; …' : ''}).`
                    : 'all already on Categories.'}{' '}
                  Each item is linked to every line in its “categories”.
                </AlertDescription>
              </Alert>
            )}
            <JsonEditor
              label="Items"
              value={text}
              onChange={(t) => (setText(t), setResult(null))}
              rows={18}
              validate={(v) => {
                const p = parseImport(v, { spec: limits.data, interests: interests.data });
                return p.ok ? [] : [p.error];
              }}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>2. Preview</CardTitle>
            <CardDescription>
              {rows.length
                ? `${valid.length} of ${rows.length} ready. Items with problems are left out.`
                : 'Valid items show here before you import.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {rows.length > 0 && (
              <div className="max-h-[420px] overflow-auto rounded-md border">
                <Table aria-label="Import preview">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Id</TableHead>
                      <TableHead>Title</TableHead>
                      <TableHead>Kind</TableHead>
                      <TableHead>Check</TableHead>
                      <TableHead>Server</TableHead>
                      <TableHead>Import</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((r) => (
                      <TableRow key={r.index}>
                        <TableCell className="font-mono text-xs">
                          {r.code && <div>{r.code}</div>}
                          <div className={r.code ? 'text-muted-foreground' : undefined}>{existingId(r) ?? r.id}</div>
                          {existingId(r) && existingId(r) !== r.id && (
                            <div className="font-sans text-muted-foreground">Updates the item with this code</div>
                          )}
                        </TableCell>
                        <TableCell className="max-w-48 truncate">{r.title}</TableCell>
                        <TableCell>{KIND_LABEL[r.kind] ?? r.kind}</TableCell>
                        <TableCell className="whitespace-normal">
                          {r.problems.length === 0 ? (
                            <span className="flex flex-col gap-0.5">
                              <span
                                className={`flex items-center gap-1 text-sm ${r.lost.length ? 'text-warning' : 'text-success'}`}
                              >
                                <CheckCircle2Icon className="size-4" aria-hidden />
                                {r.lost.length ? 'Ready, but loses something' : 'Ready'}
                              </span>
                              <RowNotes row={r} picture={!!imageFor(r)} />
                            </span>
                          ) : (
                            <ul className="flex flex-col gap-0.5 text-xs text-destructive">
                              {r.problems.map((p) => (
                                <li key={p} className="flex gap-1">
                                  <XCircleIcon className="mt-0.5 size-3 shrink-0" aria-hidden />
                                  {p}
                                </li>
                              ))}
                            </ul>
                          )}
                        </TableCell>
                        <TableCell className="whitespace-normal">
                          <ServerCell
                            result={r.item && server ? server[valid.indexOf(r)] : undefined}
                            to={{ pillar: r.pillar, kind: r.kind }}
                          />
                        </TableCell>
                        <TableCell className="whitespace-normal">
                          {r.item && (
                            <PlanCell
                              decision={decisionOf(r)}
                              result={server?.[valid.indexOf(r)]}
                              label={r.code ?? r.id}
                              on={overwrite.has(r.index)}
                              onChange={(on) => {
                                const next = new Set(overwrite);
                                if (on) next.add(r.index);
                                else next.delete(r.index);
                                setOverwrite(next);
                              }}
                              replaceOn={replaceLive.has(r.index)}
                              onReplace={(on) => {
                                const next = new Set(replaceLive);
                                if (on) next.add(r.index);
                                else next.delete(r.index);
                                setReplaceLive(next);
                              }}
                            />
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
            <Form {...form}>
              <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
                <FormFieldTextarea
                  control={form.control}
                  name="note"
                  label="Note for the clinician (optional)"
                  rows={2}
                  maxLength={500}
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={valid.length === 0 || check.isPending || matches.isFetching || blocking.length > 0}
                    onClick={() => void runCheck()}
                  >
                    <SearchCheckIcon />
                    {check.isPending ? 'Checking…' : 'Check against the server'}
                  </Button>
                  <Button
                    type="submit"
                    disabled={!server || going.length === 0 || busy || matches.isFetching || blocking.length > 0}
                  >
                    <UploadIcon />
                    {busy ? (progress ?? 'Importing…') : `Import ${going.length || ''} as drafts in review`}
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  The check runs the import on the server without writing anything: it finds ids that already exist
                  (their draft would be replaced), items the server rejects, and matches with held content. An item
                  whose code already exists (“WAR-Q01”) updates that item instead of making a new one. Import sends only
                  what the check cleared: an entry that holds nothing new is skipped, and an item with a draft keeps it
                  unless you tick “Replace its draft”.
                </p>
              </form>
            </Form>
            {result && (
              <Alert>
                <CheckCircle2Icon />
                <AlertTitle>Import finished</AlertTitle>
                <AlertDescription>
                  <div className="flex flex-wrap gap-2">
                    <StatusBadge status="delivered" label={`${result.created.length} created`} />
                    <StatusBadge status="pending" label={`${result.updated.length} updated`} />
                    <StatusBadge status="failed" label={`${result.rejected.length} rejected`} />
                  </div>
                  {noPicture.length > 0 && (
                    <p className="mt-2 text-sm text-destructive">
                      Imported without its picture (the upload failed): {noPicture.join(', ')}. Add it on the item, or
                      choose the pictures and import the file again: those items update.
                    </p>
                  )}
                  <ul className="mt-2 flex flex-col gap-1" aria-label="Import results">
                    {result.results.map((r, i) => (
                      <li key={`${r.id}-${i}`} className="flex flex-wrap items-baseline gap-2">
                        <span className="font-mono">{r.id || '(no id)'}</span>
                        <ServerCell result={r} done />
                      </li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}

/** What the panel filled in, what an entry loses, and its picture. */
function RowNotes({ row, picture }: { row: ImportRow; picture: boolean }) {
  return (
    <>
      {row.lost.map((l) => (
        <span key={l} className="text-xs text-warning">
          Not carried: {l}
        </span>
      ))}
      {row.filled.map((f) => (
        <span key={f} className="text-xs text-muted-foreground">
          Filled in: {f}
        </span>
      ))}
      {row.image && (
        <span className={`text-xs ${picture ? 'text-success' : 'text-muted-foreground'}`}>
          Picture {row.image}: {picture ? 'chosen' : 'not chosen (add it with Choose pictures, or later on the item)'}
        </span>
      )}
    </>
  );
}

/** Whether the row goes in, and the tick that lets it replace an existing draft. */
function PlanCell({
  decision,
  result,
  label,
  on,
  onChange,
  replaceOn,
  onReplace,
}: {
  decision: ImportDecision;
  result: ContentImportItemResult | undefined;
  label: string;
  on: boolean;
  onChange: (on: boolean) => void;
  replaceOn: boolean;
  onReplace: (on: boolean) => void;
}) {
  const live = result?.status === 'updated' && result.replacedLive != null;
  const replaces = result?.status === 'updated' && !!result.replacedDraft && decision.why !== 'unchanged' && !live;
  return (
    <span className="flex flex-col gap-1 text-xs">
      <span className={decision.send ? 'text-success' : 'text-muted-foreground'}>{DECISION_LABEL[decision.why]}</span>
      {live && (
        <label className="flex items-center gap-1.5">
          <Checkbox
            checked={replaceOn}
            onCheckedChange={(v) => onReplace(v === true)}
            aria-label={`Replace the live item ${label}`}
          />
          Replace the live item
        </label>
      )}
      {replaces && (
        <label className="flex items-center gap-1.5">
          <Checkbox
            checked={on}
            onCheckedChange={(v) => onChange(v === true)}
            aria-label={`Replace the draft of ${label}`}
          />
          Replace its draft
        </label>
      )}
    </span>
  );
}

/** One item's server outcome: new, replaces a draft, rejected (with the server's details), held. */
function ServerCell({
  result,
  done,
  to,
}: {
  result: ContentImportItemResult | undefined;
  done?: boolean;
  /** The file's tab and type for this row (the check names where a moved record goes). */
  to?: { pillar: string; kind: string };
}) {
  if (!result) return <span className="text-xs text-muted-foreground">Not checked</span>;
  const held = result.held?.length ? (
    <span className="flex items-start gap-1 text-xs text-destructive">
      <ShieldAlertIcon className="mt-0.5 size-3 shrink-0" aria-hidden />
      Held content: {result.held.join('; ')}
    </span>
  ) : null;
  if (result.status === 'rejected')
    return (
      <span className="flex flex-col text-xs text-destructive">
        <span>Rejected: {result.reason}</span>
        {result.details?.map((d) => (
          <span key={d}>{d}</span>
        ))}
      </span>
    );
  const what =
    result.status === 'created'
      ? done
        ? 'Created, in review'
        : 'New item'
      : `${done ? 'Updated' : 'Exists'}: ${
          result.replacedDraft
            ? `replaces its draft (${STATE_LABEL[result.replacedDraft]})`
            : 'becomes its draft in review'
        }`;
  const limitLines = (result.limits ?? []).filter((l) => !isDroppedAdviceLine(l));
  return (
    <span className="flex flex-col gap-0.5">
      <span className={result.status === 'updated' ? 'text-xs text-warning' : 'text-xs text-success'}>{what}</span>
      {result.matchedCode && (
        <span className="text-xs text-muted-foreground">
          Found by its code {result.matchedCode} (sent as {result.askedId})
        </span>
      )}
      {result.movedFrom && result.replacedLive == null && (
        <span className="text-xs text-warning" aria-label="Moved">
          {done ? 'Moved' : 'Moves'} from {placeLabel(result.movedFrom)}
          {to ? ` to ${placeLabel(to)}` : ''}: the old record isn’t live, so it takes this file’s tab and type
        </span>
      )}
      {result.movedFrom && result.replacedLive != null && (
        <span className="text-xs text-warning" aria-label="Replaces the live item">
          {done ? 'Replaced' : 'Live'} v{result.replacedLive} in {placeLabel(result.movedFrom)}
          {to ? `, ${done ? 'now' : 'can become'} ${placeLabel(to)}` : ''}: replacing keeps its id and code, unpublishes
          it, and the new type waits for approval (then restore it)
        </span>
      )}
      {held}
      {limitLines.length ? (
        <span className="flex flex-col text-xs text-destructive" aria-label="Content limits">
          <span>Breaks its template: approval refuses it until fixed</span>
          {limitLines.map((l) => (
            <span key={l} className="font-mono">
              {l}
            </span>
          ))}
        </span>
      ) : null}
    </span>
  );
}

/** "Do › Do at home". */
const placeLabel = (p: { pillar: string; kind: string }) =>
  `${PILLAR_LABEL[p.pillar as keyof typeof PILLAR_LABEL] ?? p.pillar} › ${KIND_LABEL[p.kind] ?? p.kind}`;
