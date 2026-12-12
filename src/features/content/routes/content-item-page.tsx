import { getRouteApi } from '@tanstack/react-router';
import { AlertTriangleIcon, InfoIcon } from 'lucide-react';
import * as React from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useFormState, type FieldPath } from 'react-hook-form';
import { toast } from 'sonner';
import { ConfirmDialog, ErrorState, PageHeader } from '@/components/shared';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Form } from '@/components/ui/form';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ApiError, errorMessage } from '@/lib/api';
import { useCan, usePermissions, useSession } from '@/stores/session';
import { contentApi } from '../api/content-api';
import {
  contentKeys,
  useApproveContent,
  useContentFacets,
  useContentItem,
  useContentLimits,
  useDiscardDraft,
  useRequestChanges,
  useDeleteContent,
  usePublishContent,
  useRestoreContent,
  useRollbackContent,
  useSaveDraft,
  useSubmitContent,
  useUnpublishContent,
} from '../api/queries';
import type { ContentItem, ContentSnapshot } from '../api/types';
import { CardsTab } from '../components/cards-tab';
import { CatalogTab } from '../components/catalog-tab';
import { ConflictBanner } from '../components/conflict-banner';
import { ContentStateBadge } from '../components/content-state-badge';
import { DeckTab } from '../components/deck-tab';
import { HistoryTab } from '../components/history-tab';
import { PreviewPanel } from '../components/preview-panel';
import {
  ApproveRefusedAlert,
  HeldBadge,
  HeldBanner,
  NeedsReviewBadge,
  ProvenancePanel,
} from '../components/review-status';
import { StepsTab } from '../components/steps-tab';
import { WorkflowBar } from '../components/workflow-bar';
import { editableSnapshot, itemTemplate, useContentEditor } from '../hooks/use-content-editor';
import { TemplateForm } from '../components/template-form';
import { MealBankFields } from '../components/meal-bank-fields';
import type { ContentLimitsSpec } from '../lib/limits';
import { useUnsavedGuard } from '../hooks/use-unsaved-guard';
import { contentState, KIND_LABEL, PILLAR_LABEL, playsField } from '../lib/labels';
import { approveRefusal, detailsToFieldErrors, isConflict, type ApproveRefusal } from '../lib/review';
import { publishActionFor } from '../lib/bulk';
import { workflowFor } from '../lib/workflow';
import { formToSnapshot, snapshotBytes, LIMITS, type EditorValues } from '../schemas/editor';

const route = getRouteApi('/_app/content/$id');

export function ContentItemPage() {
  const { id } = route.useParams();
  const item = useContentItem(id);
  // The templates (GET admin/content/limits) decide the form: wait for them, but never block on them.
  const limits = useContentLimits();
  if (item.error)
    return <ErrorState error={item.error} title="Could not load this item" onRetry={() => void item.refetch()} />;
  if (!item.data || (limits.isPending && !limits.error))
    return (
      <div className="flex flex-col gap-4" aria-busy="true">
        <Skeleton className="h-8 w-72" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  return <Editor key={item.data.id} item={item.data} spec={limits.data} specError={!!limits.error} />;
}

function serverProblems(e: unknown): string[] | null {
  return e instanceof ApiError && e.code === 'INVALID_CONTENT' && Array.isArray(e.details)
    ? (e.details as string[])
    : null;
}

function Editor({ item, spec, specError }: { item: ContentItem; spec?: ContentLimitsSpec; specError: boolean }) {
  const { tab = 'catalog' } = route.useSearch();
  const navigate = route.useNavigate();
  const qc = useQueryClient();
  const staff = useSession((s) => s.staff);
  const permissions = usePermissions();
  const canEdit = useCan('content.edit');
  const facets = useContentFacets();
  const { form, baseRev, stale, markConflict, resetTo, setWriting } = useContentEditor(item, spec);
  const template = itemTemplate(item, spec);
  const { isDirty, isValid } = useFormState({ control: form.control });
  const [problems, setProblems] = React.useState<string[] | null>(null);
  const [reloading, setReloading] = React.useState(false);
  // 409 DECK_TOO_SHORT / CONTENT_LIMIT from approve: the server's answer until the next write.
  const [refusal, setRefusal] = React.useState<ApproveRefusal | null>(null);

  const save = useSaveDraft(item.id);
  const discard = useDiscardDraft(item.id);
  const submit = useSubmitContent(item.id);
  const approve = useApproveContent(item.id);
  const changes = useRequestChanges(item.id);
  const unpublish = useUnpublishContent(item.id);
  const restore = useRestoreContent(item.id);
  const remove = useDeleteContent();
  const rollback = useRollbackContent(item.id);
  const publishNow = usePublishContent(item.id);
  const busy = [save, discard, submit, approve, changes, unpublish, restore, rollback, remove, publishNow].some(
    (m) => m.isPending,
  );

  const readOnly = !canEdit;
  const wf = workflowFor(item, [...permissions], { dirty: isDirty, valid: isValid, busy, stale });
  const publishState = publishActionFor(item, [...permissions], { dirty: isDirty, valid: isValid, busy, stale });
  const blocker = useUnsavedGuard(isDirty && !readOnly);
  const plays = playsField(item.kind);
  const tabValue =
    template && (tab === 'cards' || tab === 'steps' || tab === 'deck')
      ? 'content'
      : !template && tab === 'content'
        ? 'catalog'
        : tab;
  const title = (editableSnapshot(item).catalog.title as string) || item.id;
  const categories = [
    ...new Set([
      ...(facets.data?.categories ?? []),
      ...(item.live?.catalog.category ? [item.live.catalog.category] : []),
    ]),
  ];

  /**
   * Runs one write with the revision this screen is based on. A 409 CONTENT_CONFLICT keeps every
   * local edit and shows the conflict banner (the dialog closes); other errors toast and keep the
   * dialog open.
   */
  const act = async (fn: (rev: number) => Promise<ContentItem>, done?: string) => {
    setWriting(true);
    try {
      const saved = await fn(baseRev);
      resetTo(saved);
      setRefusal(null);
      if (done) toast.success(done);
    } catch (e) {
      if (isConflict(e)) {
        markConflict();
        return;
      }
      const refused = approveRefusal(e);
      if (refused) {
        setRefusal(refused);
        return;
      }
      toast.error(errorMessage(e));
      throw e;
    } finally {
      setWriting(false);
    }
  };

  /** Deletes the item (not live), then leaves for the list. A conflict shows the banner as for any write. */
  const onDelete = async () => {
    setWriting(true);
    try {
      await remove.mutateAsync({ id: item.id, rev: baseRev });
      toast.success(`Deleted ${item.code ?? item.id}`);
      await navigate({ to: '/content' });
      qc.removeQueries({ queryKey: contentKeys.item(item.id) });
    } catch (e) {
      if (isConflict(e)) {
        markConflict();
        return;
      }
      toast.error(errorMessage(e));
      throw e;
    } finally {
      setWriting(false);
    }
  };

  const reload = async () => {
    setReloading(true);
    try {
      const fresh = await qc.fetchQuery({
        queryKey: contentKeys.item(item.id),
        queryFn: () => contentApi.get(item.id),
        staleTime: 0,
      });
      resetTo(fresh);
      setProblems(null);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setReloading(false);
    }
  };

  const onSave = form.handleSubmit(
    async (values) => {
      const snapshot = formToSnapshot(values);
      if (snapshotBytes(snapshot) > LIMITS.snapshotBytes) {
        setProblems(['snapshot: at most 256 KB']);
        return;
      }
      setProblems(null);
      try {
        await act((rev) => save.mutateAsync({ snapshot, rev }), 'Draft saved');
      } catch (e) {
        const details = serverProblems(e);
        if (!details) return;
        // Field-level: mark each field the server named; list everything above the tabs.
        const { mapped } = detailsToFieldErrors(details);
        for (const m of mapped)
          form.setError(m.path as FieldPath<EditorValues>, { type: 'server', message: m.message });
        setProblems(details);
      }
    },
    () => toast.error('Some fields need attention before saving.'),
  );

  /** QC 24 B6: the form's edits (if any) saved, submitted and approved in one call. */
  const onPublish = async (note?: string) => {
    let snapshot: ContentSnapshot | undefined;
    if (isDirty) {
      if (!(await form.trigger())) {
        toast.error('Some fields need attention before publishing.');
        return;
      }
      snapshot = formToSnapshot(form.getValues());
      if (snapshotBytes(snapshot) > LIMITS.snapshotBytes) {
        setProblems(['snapshot: at most 256 KB']);
        return;
      }
    }
    setProblems(null);
    try {
      await act((rev) => publishNow.mutateAsync({ rev, snapshot, note }), 'Saved and published');
    } catch (e) {
      const details = serverProblems(e);
      if (details) setProblems(details);
      throw e;
    }
  };

  const localJson = isDirty ? JSON.stringify(formToSnapshot(form.getValues()), null, 2) : null;

  return (
    <Form {...form}>
      <PageHeader
        title={title}
        meta={
          <>
            <ContentStateBadge state={contentState(item)} version={item.liveVersion} />
            {item.needsReview && <NeedsReviewBadge />}
            {item.heldMatch && <HeldBadge />}
            {item.draft?.source === 'n8n' && <Badge variant="outline">From n8n</Badge>}
          </>
        }
        description={
          <span className="flex flex-wrap items-center gap-x-2">
            <span className="font-mono">{item.code ?? 'No code'}</span>·<span>{PILLAR_LABEL[item.pillar]}</span>·
            <span>{KIND_LABEL[item.kind] ?? item.kind}</span>·<span className="font-mono">{item.id}</span>
          </span>
        }
      />
      <WorkflowBar
        item={item}
        userId={staff ? `staff:${staff.id}` : undefined}
        workflow={wf}
        dirty={isDirty}
        onSave={() => void onSave()}
        onResetLocal={() => resetTo(item)}
        onDiscard={() => act((rev) => discard.mutateAsync({ rev }), 'Draft discarded')}
        onSubmit={(note) => act((rev) => submit.mutateAsync({ rev, note }), 'Sent for review')}
        onApprove={(v) => act((rev) => approve.mutateAsync({ rev, ...v }), 'Approved and published')}
        onRequestChanges={(note) => act((rev) => changes.mutateAsync({ rev, note }), 'Sent back with your note')}
        onUnpublish={() => act((rev) => unpublish.mutateAsync({ rev }), 'Unpublished')}
        onRestore={() => act((rev) => restore.mutateAsync({ rev }), 'Restored')}
        onDelete={onDelete}
        publish={publishState}
        onPublish={onPublish}
      />
      {stale && <ConflictBanner localJson={localJson} onReload={() => void reload()} reloading={reloading} />}
      {item.heldMatch && <HeldBanner match={item.heldMatch} />}
      <ProvenancePanel item={item} />
      {refusal && <ApproveRefusedAlert refusal={refusal} itemId={item.id} showLink={false} />}
      {specError && (
        <Alert>
          <InfoIcon />
          <AlertTitle>Templates not available</AlertTitle>
          <AlertDescription>
            The content limits could not be loaded, so this item opens in the general editor. Approve still checks them.
          </AlertDescription>
        </Alert>
      )}
      {spec && !template && (
        <Alert>
          <InfoIcon />
          <AlertTitle>This item fits no template</AlertTitle>
          <AlertDescription>
            It keeps its Release 1 format, so it opens in the general editor. New items always start from a template.
          </AlertDescription>
        </Alert>
      )}
      {readOnly && (
        <Alert>
          <InfoIcon />
          <AlertTitle>Read only</AlertTitle>
          <AlertDescription>
            Your role can't edit drafts. Reviewers approve here; editors change drafts.
          </AlertDescription>
        </Alert>
      )}
      {problems && (
        <Alert variant="destructive">
          <AlertTriangleIcon />
          <AlertTitle>The server did not accept this draft</AlertTitle>
          <AlertDescription>
            <ul className="list-disc pl-4">
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0">
          <Tabs
            value={tabValue}
            onValueChange={(t) => void navigate({ search: { tab: t as typeof tab }, replace: true })}
          >
            {template && spec ? (
              <TabsList className="w-full justify-start overflow-x-auto sm:w-fit" aria-label="Editor sections">
                <TabsTrigger value="catalog">Catalog</TabsTrigger>
                <TabsTrigger value="content">Content</TabsTrigger>
                <TabsTrigger value="history">History</TabsTrigger>
              </TabsList>
            ) : (
              <TabsList className="w-full justify-start overflow-x-auto sm:w-fit" aria-label="Editor sections">
                <TabsTrigger value="catalog">Catalog</TabsTrigger>
                <TabsTrigger value="cards">
                  Cards {plays === 'cards' && <span className="size-1.5 rounded-full bg-brand" aria-label="(plays)" />}
                </TabsTrigger>
                <TabsTrigger value="steps">
                  Steps {plays === 'steps' && <span className="size-1.5 rounded-full bg-brand" aria-label="(plays)" />}
                </TabsTrigger>
                <TabsTrigger value="deck">
                  Deck {plays === 'deck' && <span className="size-1.5 rounded-full bg-brand" aria-label="(plays)" />}
                </TabsTrigger>
                <TabsTrigger value="history">History</TabsTrigger>
              </TabsList>
            )}
            <TabsContent value="catalog" className="mt-2">
              <fieldset disabled={readOnly} className="min-w-0">
                <CatalogTab
                  categories={categories}
                  kind={item.kind}
                  pillar={item.pillar}
                  templateMode={!!template}
                  template={template}
                  lockedSub={template?.template === 'cook-together' ? 'Cook together' : undefined}
                />
              </fieldset>
            </TabsContent>
            {template && spec && (
              <TabsContent value="content" className="mt-2">
                <TemplateForm
                  spec={spec}
                  template={template}
                  pillar={item.pillar}
                  live={item.live}
                  readOnly={readOnly}
                />
                {!readOnly && template.template === 'cook-together' && <MealBankFields />}
              </TabsContent>
            )}
            <TabsContent value="cards" className="mt-2">
              <fieldset disabled={readOnly} className="min-w-0">
                <CardsTab readOnly={readOnly} plays={plays === 'cards'} />
              </fieldset>
            </TabsContent>
            <TabsContent value="steps" className="mt-2">
              <fieldset disabled={readOnly} className="min-w-0">
                <StepsTab readOnly={readOnly} plays={plays === 'steps'} />
              </fieldset>
            </TabsContent>
            <TabsContent value="deck" className="mt-2">
              <fieldset disabled={readOnly} className="min-w-0">
                <DeckTab readOnly={readOnly} required={plays === 'deck'} />
              </fieldset>
            </TabsContent>
            <TabsContent value="history" className="mt-2">
              <HistoryTab
                item={item}
                dirty={isDirty}
                onRollback={(version, note) =>
                  act((rev) => rollback.mutateAsync({ version, rev, note }), `Version ${version} is live again`)
                }
              />
            </TabsContent>
          </Tabs>
        </div>
        <aside className="xl:sticky xl:top-32">
          <PreviewPanel kind={item.kind} template={template} spec={spec} pillar={item.pillar} />
        </aside>
      </div>
      <ConfirmDialog
        open={blocker.status === 'blocked'}
        onOpenChange={(o) => !o && blocker.status === 'blocked' && blocker.reset()}
        title="Leave without saving?"
        description="Your edits to this item are not saved yet."
        confirmLabel="Leave without saving"
        cancelLabel="Keep editing"
        destructive
        onConfirm={() => blocker.status === 'blocked' && blocker.proceed()}
      />
    </Form>
  );
}
