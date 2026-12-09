import { zodResolver } from '@hookform/resolvers/zod';
import { Link } from '@tanstack/react-router';
import { AlertTriangleIcon, BotIcon, LockIcon, UserRoundIcon } from 'lucide-react';
import * as React from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { Can, FormDialog, FormFieldSelect, FormFieldTextarea, StatusBadge } from '@/components/shared';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Form } from '@/components/ui/form';
import { Separator } from '@/components/ui/separator';
import { formatDateTime, formatRelative } from '@/lib/format';
import { useAddReportNote, useSetReportStatus } from '../api/queries';
import { NEXT_STATUS, REPORT_OUTCOMES, type ReportDetail, type ReportOutcome, type ReportStatus } from '../api/types';
import { MOVE_LABEL, OUTCOME_LABEL, REASON_LABEL, STATUS_LABEL, TARGET_LABEL, UNVERIFIED_AI } from '../lib/labels';
import { actionSchema, moveSchema, reportNoteSchema } from '../schemas/reports';

const MOVE_HELP: Partial<Record<ReportStatus, string>> = {
  in_review: 'Marks the report as yours to look at. A note is optional.',
  actioned: 'Records what was done. This is a record only: suspend, unlink or delete from the person’s account page.',
  dismissed: 'Nothing needed doing. Starts the retention clocks.',
  closed: 'Files the report away. Nothing reopens a closed report.',
};

function Person({ id, email, label }: { id: string | null; email: string | null; label: string }) {
  if (!id) return <span className="text-muted-foreground">{label}</span>;
  const name = email ?? 'Account deleted or not reachable';
  return (
    <span className="flex flex-col">
      <Can perm="users.read" fallback={<span className="font-medium">{name}</span>}>
        <Link to="/users/$id" params={{ id }} className="font-medium hover:underline">
          {name}
        </Link>
      </Can>
      <span className="font-mono text-xs text-muted-foreground">{id}</span>
    </span>
  );
}

function NoteForm({ reportId }: { reportId: string }) {
  const add = useAddReportNote();
  const form = useForm({ resolver: zodResolver(reportNoteSchema), defaultValues: { text: '' } });
  const submit = form.handleSubmit(async ({ text }) => {
    await add.mutateAsync({ id: reportId, text });
    form.reset({ text: '' });
    toast.success('Note added');
  });
  return (
    <Form {...form}>
      <form onSubmit={submit} className="flex flex-col gap-2" noValidate>
        <FormFieldTextarea
          control={form.control}
          name="text"
          label="Add a note"
          rows={3}
          maxLength={2000}
          description="Staff only. Never sent to the reporter or the reported person."
        />
        <Button type="submit" size="sm" variant="outline" className="self-end" disabled={form.formState.isSubmitting}>
          Add note
        </Button>
      </form>
    </Form>
  );
}

/** One report: the snapshot in a bounded box, who and what, AI meta, history, notes and the moves. */
export function ReportDetailView({ report }: { report: ReportDetail }) {
  const [move, setMove] = React.useState<ReportStatus | null>(null);
  const setStatus = useSetReportStatus();
  const next = NEXT_STATUS[report.status];
  const resolved = !!report.resolvedAt;

  const rows: [string, React.ReactNode][] = [
    ['Reason', REASON_LABEL[report.reason]],
    ['What', TARGET_LABEL[report.target]],
    ['From', report.ai ? 'AI' : 'Partner'],
    ['Status', <StatusBadge key="s" status={report.status} />],
    ['Outcome', report.outcome ? OUTCOME_LABEL[report.outcome] : 'None yet'],
    ['Filed', `${formatDateTime(report.createdAt)} (${formatRelative(report.createdAt)})`],
    ['Reported by', <Person key="r" id={report.reporterId} email={report.reporterEmail} label="Unknown" />],
    [
      'Reported person',
      <Person
        key="p"
        id={report.reportedUserId}
        email={report.reportedEmail}
        label={report.target === 'ai_reply' ? 'Nobody (Third Ear wrote it)' : 'Nobody (no single author)'}
      />,
    ],
  ];
  if (report.aiMeta)
    rows.push([
      'AI',
      <span key="ai" className="flex flex-col text-sm">
        <span>{report.aiMeta.source === 'third_ear' ? 'Third Ear reply' : 'AI-made quiz or game'}</span>
        <span className="font-mono text-xs text-muted-foreground">
          {[report.aiMeta.mode, report.aiMeta.model, report.aiMeta.promptVersion].filter(Boolean).join(' · ') ||
            'No model details'}
        </span>
      </span>,
    ]);
  rows.push(
    [
      'Snapshot',
      report.snapshotPurged
        ? 'Deleted'
        : resolved && report.retention.snapshotPurgesAt
          ? `Deleted on ${formatDateTime(report.retention.snapshotPurgesAt)}`
          : 'Kept until resolved',
    ],
    [
      'Record',
      resolved && report.retention.recordDeletedAt
        ? `Deleted on ${formatDateTime(report.retention.recordDeletedAt)}`
        : 'Kept until resolved',
    ],
  );

  return (
    <div className="flex flex-col gap-4">
      {report.reason === 'self_harm' && (
        <Alert variant="destructive">
          <AlertTriangleIcon />
          <AlertTitle>Self-harm report</AlertTitle>
          <AlertDescription>
            The app already showed the reporter crisis help. The panel cannot contact anyone.
          </AlertDescription>
        </Alert>
      )}
      <section aria-label="Reported text" className="rounded-md border-2 border-dashed border-border p-3 text-sm">
        <p className="mb-2 flex items-center gap-1 text-xs font-medium text-muted-foreground">
          <LockIcon className="size-3" />
          What was reported (staff only; never copy it elsewhere)
        </p>
        {report.snapshot ? (
          <div className="flex flex-col gap-2">
            {report.snapshot.context && (
              <p className="text-muted-foreground">
                <span className="font-medium">On: </span>
                {report.snapshot.context}
              </p>
            )}
            <blockquote className="border-l-2 pl-3 whitespace-pre-wrap" data-testid="report-snapshot">
              {report.snapshot.text}
            </blockquote>
            {report.ai && !report.verified && (
              <p className="flex items-center gap-1 text-warning">
                <BotIcon className="size-3.5" />
                {UNVERIFIED_AI}. This is the text the reporter sent.
              </p>
            )}
            <p>
              <span className="font-medium">
                <UserRoundIcon className="mr-1 inline size-3" />
                Reporter’s note:{' '}
              </span>
              {report.snapshot.note ?? <span className="text-muted-foreground">None</span>}
            </p>
          </div>
        ) : (
          <p className="text-muted-foreground">
            The snapshot was deleted (retention or an account deletion). The record stays.
          </p>
        )}
        {report.subjectDeleted && <p className="mt-2 text-muted-foreground">The item itself was deleted since.</p>}
      </section>

      <dl className="grid grid-cols-[8rem_minmax(0,1fr)] gap-x-3 gap-y-2 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="min-w-0 break-words">{v}</dd>
          </div>
        ))}
      </dl>

      {next.length > 0 && (
        <Can perm="reports.act">
          <div className="flex flex-wrap gap-2">
            {next.map((s) => (
              <Button key={s} size="sm" variant={s === 'actioned' ? 'default' : 'outline'} onClick={() => setMove(s)}>
                {MOVE_LABEL[s]}
              </Button>
            ))}
          </div>
        </Can>
      )}

      <Separator />
      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">History</h3>
        <ol className="flex flex-col gap-2 text-sm" aria-label="History">
          {report.history.map((e, i) => (
            <li key={i} className="border-l-2 pl-3">
              <span className="text-muted-foreground">
                <time dateTime={e.at}>{formatDateTime(e.at)}</time> ·{' '}
                {e.byName ?? (e.by.startsWith('user:') ? 'Reporter' : e.by)}
              </span>
              <p>
                {e.action === 'filed'
                  ? 'Filed'
                  : e.to
                    ? `${e.from ? STATUS_LABEL[e.from] : '?'} → ${STATUS_LABEL[e.to]}`
                    : e.action}
                {e.outcome && ` · ${OUTCOME_LABEL[e.outcome]}`}
              </p>
            </li>
          ))}
        </ol>
      </div>

      <Separator />
      <div className="flex flex-col gap-3">
        <h3 className="text-sm font-semibold">Staff notes ({report.staffNotes.length})</h3>
        {report.staffNotes.length === 0 ? (
          <p className="text-sm text-muted-foreground">No notes yet.</p>
        ) : (
          <ol className="flex flex-col gap-3" aria-label="Staff notes">
            {report.staffNotes.map((n) => (
              <li key={n.id} className="rounded-md bg-muted/50 p-3 text-sm">
                <p className="mb-1 text-xs text-muted-foreground">
                  {n.byName ?? n.by} · <time dateTime={n.at}>{formatRelative(n.at)}</time>
                </p>
                <p className="whitespace-pre-wrap">{n.text}</p>
              </li>
            ))}
          </ol>
        )}
        <Can perm="reports.act">
          <NoteForm reportId={report.id} />
        </Can>
      </div>

      {next.map((s) => (
        <FormDialog
          key={s}
          open={move === s}
          onOpenChange={(o) => !o && setMove(null)}
          title={`${MOVE_LABEL[s]}?`}
          description={MOVE_HELP[s]}
          schema={s === 'actioned' ? actionSchema : moveSchema}
          defaultValues={{ note: '', outcome: undefined }}
          submitLabel={MOVE_LABEL[s]}
          onSubmit={async ({ note, outcome }) => {
            await setStatus.mutateAsync({
              id: report.id,
              status: s,
              ...(s === 'actioned' ? { outcome: outcome as ReportOutcome } : {}),
              ...(note ? { note } : {}),
              expectedVersion: report.version,
            });
            toast.success(`Report ${STATUS_LABEL[s].toLowerCase()}`);
          }}
        >
          {(f) => (
            <>
              {s === 'actioned' && (
                <FormFieldSelect
                  control={f.control}
                  name="outcome"
                  label="What was done"
                  options={REPORT_OUTCOMES.map((o) => ({ value: o, label: OUTCOME_LABEL[o] }))}
                />
              )}
              <FormFieldTextarea control={f.control} name="note" label="Note (optional)" rows={3} maxLength={2000} />
            </>
          )}
        </FormDialog>
      ))}
    </div>
  );
}
