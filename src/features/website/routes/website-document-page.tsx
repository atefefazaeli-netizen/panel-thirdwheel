import { zodResolver } from '@hookform/resolvers/zod';
import { getRouteApi } from '@tanstack/react-router';
import { ExternalLinkIcon, SaveIcon, SendIcon, TriangleAlertIcon, Undo2Icon } from 'lucide-react';
import * as React from 'react';
import { useForm, useFormState, useWatch, type FieldValues, type Resolver } from 'react-hook-form';
import { toast } from 'sonner';
import {
  Can,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  FormDialog,
  FormFieldTextarea,
  PageHeader,
} from '@/components/shared';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Form } from '@/components/ui/form';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ApiError, errorMessage } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { cleanSearch } from '@/lib/search';
import { useCan } from '@/stores/session';
import {
  isWebsiteConflict,
  useDiscardWebsiteDraft,
  usePublishWebsite,
  useSaveWebsiteDraft,
  useWebsite,
} from '../api/queries';
import {
  isWebsiteKey,
  type WebsiteAdmin,
  type WebsiteContent,
  type WebsiteDocument,
  type WebsiteKey,
  type WebsiteRefresh,
} from '../api/types';
import { DocumentFields } from '../components/document-fields';
import { DocumentState } from '../components/document-state';
import { HistoryCard } from '../components/history-card';
import { PreviewFrame } from '../components/preview-frame';
import { RefreshNotice } from '../components/refresh-notice';
import { useUnsavedGuard } from '../hooks/use-unsaved-guard';
import { DOCUMENT_HINTS, fieldLabel, previewViewOf } from '../lib/labels';
import { publishSchema, schemaFor, type PublishValues } from '../schemas/content';
import type { WebsiteTab } from '../schemas/search';

const route = getRouteApi('/_app/website/$key');

export function WebsiteDocumentPage() {
  const { key } = route.useParams();
  const site = useWebsite();
  const [refresh, setRefresh] = React.useState<{ key: string; result: WebsiteRefresh } | null>(null);
  if (!isWebsiteKey(key)) {
    return <EmptyState title="No such page" description="The website has no document with this name." />;
  }
  if (site.error) return <ErrorState error={site.error} onRetry={() => void site.refetch()} />;
  const doc = site.data?.documents.find((d) => d.key === key);
  if (!site.data || !doc) return <Skeleton className="h-96" />;
  // A new rev (a save, a publish, someone else's write that was loaded) starts the form again from the
  // server's copy. What the last publish said about the site refresh is kept here, above that restart.
  return (
    <Editor
      key={`${doc.key}:${doc.rev}`}
      site={site.data}
      doc={doc}
      onReload={() => void site.refetch()}
      refresh={refresh?.key === doc.key ? refresh.result : null}
      setRefresh={(result) => setRefresh(result ? { key: doc.key, result } : null)}
    />
  );
}

function Editor({
  site,
  doc,
  onReload,
  refresh,
  setRefresh,
}: {
  site: WebsiteAdmin;
  doc: WebsiteDocument;
  onReload: () => void;
  refresh: WebsiteRefresh | null;
  setRefresh: (r: WebsiteRefresh | null) => void;
}) {
  const { tab = 'edit', page = 1 } = route.useSearch();
  const navigate = route.useNavigate();
  const canEdit = useCan('website.edit');
  const form = useForm<FieldValues>({
    resolver: zodResolver(schemaFor(doc.key)) as unknown as Resolver<FieldValues>,
    defaultValues: doc.draft,
    mode: 'onChange',
  });
  const { isDirty } = useFormState({ control: form.control });
  const values = useWatch({ control: form.control }) as WebsiteContent;
  const [conflict, setConflict] = React.useState(false);
  const [serverProblems, setServerProblems] = React.useState<string[] | null>(null);
  const [publishOpen, setPublishOpen] = React.useState(false);
  const [discardOpen, setDiscardOpen] = React.useState(false);
  const save = useSaveWebsiteDraft();
  const publish = usePublishWebsite();
  const discard = useDiscardWebsiteDraft();
  const blocker = useUnsavedGuard(isDirty);
  const publishable = doc.changed.length > 0;
  const busy = save.isPending || publish.isPending || discard.isPending;

  // Every document as the preview should show it: drafts, with this form's values on top.
  const previewKey = JSON.stringify(values);
  const previewDocuments = React.useMemo(
    () => ({
      ...(Object.fromEntries(site.documents.map((d) => [d.key, d.draft])) as Record<WebsiteKey, WebsiteContent>),
      [doc.key]: JSON.parse(previewKey) as WebsiteContent,
    }),
    [site.documents, doc.key, previewKey],
  );

  const setTab = (next: string) =>
    void navigate({
      search: (s) => cleanSearch({ ...s, tab: next === 'edit' ? undefined : (next as WebsiteTab), page: undefined }),
    });

  const onFailure = (e: unknown) => {
    if (isWebsiteConflict(e)) setConflict(true);
    toast.error(errorMessage(e));
  };

  const onSave = form.handleSubmit(
    async (v) => {
      setServerProblems(null);
      try {
        await save.mutateAsync({ key: doc.key, content: v, expectedRev: doc.rev });
        toast.success('Draft saved. The website does not change until you publish.');
      } catch (e) {
        // 400 INVALID_WEBSITE_CONTENT lists every problem in `details`.
        if (e instanceof ApiError && e.code === 'INVALID_WEBSITE_CONTENT' && Array.isArray(e.details))
          setServerProblems(e.details as string[]);
        onFailure(e);
      }
    },
    () => {
      toast.error('Some fields need attention before saving.');
      setTab('edit');
    },
  );

  return (
    <>
      <PageHeader
        title={doc.label}
        description={DOCUMENT_HINTS[doc.key]}
        meta={<DocumentState doc={doc} dirty={isDirty} />}
        actions={
          <>
            {site.siteUrl && (
              <Button variant="ghost" asChild>
                <a href={`${site.siteUrl}${doc.path}`} target="_blank" rel="noopener noreferrer">
                  <ExternalLinkIcon /> View on site
                </a>
              </Button>
            )}
            <Can perm="website.edit">
              <Button
                variant="outline"
                disabled={!publishable || isDirty || busy || conflict}
                onClick={() => setDiscardOpen(true)}
              >
                <Undo2Icon /> Discard draft
              </Button>
              <Button variant="outline" disabled={!isDirty || busy || conflict} onClick={() => void onSave()}>
                <SaveIcon /> {save.isPending ? 'Saving…' : 'Save draft'}
              </Button>
            </Can>
            <Can perm="website.publish">
              <Button disabled={!publishable || isDirty || busy || conflict} onClick={() => setPublishOpen(true)}>
                <SendIcon /> Publish
              </Button>
            </Can>
          </>
        }
      />
      <p className="-mt-3 text-sm text-muted-foreground">
        {doc.publishedVersion === 0
          ? 'Live: the content the site launched with'
          : `Live: version ${doc.publishedVersion}, published ${formatDateTime(doc.publishedAt)}${doc.publishedByName ? ` by ${doc.publishedByName}` : ''}`}
        {doc.updatedAt && publishable
          ? ` · draft saved ${formatDateTime(doc.updatedAt)}${doc.updatedByName ? ` by ${doc.updatedByName}` : ''}`
          : ''}
        {isDirty ? ' · save the draft before publishing' : ''}
      </p>

      {refresh && <RefreshNotice refresh={refresh} onRefreshed={setRefresh} />}
      {serverProblems && serverProblems.length > 0 && (
        <Alert variant="destructive">
          <TriangleAlertIcon />
          <AlertTitle>The server did not accept the draft</AlertTitle>
          <AlertDescription>
            <ul className="list-disc pl-4">
              {serverProblems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}
      {conflict && (
        <Alert variant="destructive">
          <TriangleAlertIcon />
          <AlertTitle>Changed by someone else</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-2">
            This document was saved or published from another window since you opened it. Load the latest, then make
            your change again. Copy any text you want to keep first.
            <Button size="sm" variant="outline" onClick={onReload}>
              Load the latest
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {doc.placeholders.length > 0 && (
        <Alert variant="warning">
          <TriangleAlertIcon />
          <AlertTitle>Still to fill in</AlertTitle>
          <AlertDescription>
            <p>
              These show highlighted on the page, and the page stays out of search engines until they are filled in.
              Company details and emails come from Site settings.
            </p>
            <ul className="list-disc pl-4">
              {doc.placeholders.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="edit">Edit</TabsTrigger>
          <TabsTrigger value="preview">Preview</TabsTrigger>
          <TabsTrigger value="history">History</TabsTrigger>
        </TabsList>
        {/* The form stays mounted on every tab, so edits survive a look at the preview. */}
        <TabsContent value="edit" forceMount hidden={tab !== 'edit'}>
          <Form {...form}>
            <form onSubmit={(e) => void onSave(e)} className="flex flex-col gap-6" noValidate>
              <DocumentFields
                docKey={doc.key}
                control={form.control}
                limits={site.limits}
                disabled={!canEdit || conflict}
              />
              <Can perm="website.edit">
                <Button type="submit" disabled={!isDirty || busy || conflict} className="self-start">
                  <SaveIcon /> {save.isPending ? 'Saving…' : 'Save draft'}
                </Button>
              </Can>
            </form>
          </Form>
        </TabsContent>
        <TabsContent value="preview">
          {tab === 'preview' && (
            <PreviewFrame siteUrl={site.siteUrl} view={previewViewOf(doc.key)} documents={previewDocuments} />
          )}
        </TabsContent>
        <TabsContent value="history">
          {tab === 'history' && (
            <HistoryCard
              site={site}
              doc={doc}
              page={page}
              onPage={(p) => void navigate({ search: (s) => cleanSearch({ ...s, page: p > 1 ? p : undefined }) })}
              onReverted={setRefresh}
            />
          )}
        </TabsContent>
      </Tabs>

      <FormDialog<PublishValues>
        open={publishOpen}
        onOpenChange={setPublishOpen}
        title={`Publish ${doc.label}?`}
        description="The website shows it right away when the refresh works, otherwise within a few minutes."
        schema={publishSchema}
        defaultValues={{ note: '' }}
        submitLabel="Publish"
        onSubmit={async (v) => {
          try {
            const out = await publish.mutateAsync({ key: doc.key, expectedRev: doc.rev, note: v.note || undefined });
            setRefresh(out.refresh);
            toast.success(
              out.refresh.ok
                ? `Published version ${out.document.publishedVersion}. The website is showing it.`
                : `Published version ${out.document.publishedVersion}.`,
            );
          } catch (e) {
            onFailure(e);
            if (isWebsiteConflict(e)) return;
            throw e;
          }
        }}
      >
        {(f) => (
          <>
            <div className="text-sm">
              <p className="font-medium">What changes</p>
              <ul className="list-disc pl-4">
                {doc.changed.map((c) => (
                  <li key={c}>{fieldLabel(c)}</li>
                ))}
              </ul>
            </div>
            {doc.placeholders.length > 0 && (
              <p className="text-sm text-warning">
                {doc.placeholders.length === 1 ? '1 placeholder is' : `${doc.placeholders.length} placeholders are`}{' '}
                still open. They will show highlighted on the page.
              </p>
            )}
            <FormFieldTextarea
              control={f.control}
              name="note"
              label="Note (optional)"
              rows={2}
              maxLength={site.limits.noteMax}
            />
          </>
        )}
      </FormDialog>

      <ConfirmDialog
        open={discardOpen}
        onOpenChange={setDiscardOpen}
        title="Discard this draft?"
        description="The document goes back to what is published. The website does not change."
        confirmLabel="Discard draft"
        cancelLabel="Keep the draft"
        destructive
        onConfirm={async () => {
          try {
            await discard.mutateAsync({ key: doc.key, expectedRev: doc.rev });
            toast.success('Draft discarded');
          } catch (e) {
            onFailure(e);
            if (isWebsiteConflict(e)) return;
            throw e;
          }
        }}
      />
      <ConfirmDialog
        open={blocker.status === 'blocked'}
        onOpenChange={(o) => !o && blocker.reset?.()}
        title="Leave without saving?"
        description="Your edits to this document are not saved."
        confirmLabel="Leave without saving"
        cancelLabel="Keep editing"
        destructive
        onConfirm={() => blocker.proceed?.()}
      />
    </>
  );
}
