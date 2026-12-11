// Weekly questions (owner, 10 Dec): the questions One question a week picks from. Data entry adds
// them, one by one or pasted; a reviewer turns them on. docs/API_CONTRACT.md › Weekly questions.
import { getRouteApi } from '@tanstack/react-router';
import { ClipboardPasteIcon, PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import * as React from 'react';
import { toast } from 'sonner';
import { Can, ConfirmDialog, EmptyState, ErrorState, PageHeader } from '@/components/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useCan } from '@/stores/session';
import { useDeleteQuestion, useSwitchQuestion, useWeeklyQuestions } from '../api/queries';
import type { QuestionGroup, WeeklyQuestion, WeeklyQuestionGroup, WeeklyQuestionList } from '../api/types';
import { PasteQuestionsDialog } from '../components/paste-questions-dialog';
import { QuestionFormDialog } from '../components/question-form-dialog';
import { audienceLabel, groupRules, textKey } from '../lib/questions';

const route = getRouteApi('/_app/content/weekly-questions');

interface Filters {
  q?: string;
  group?: QuestionGroup;
  show?: 'on' | 'off';
}

export function WeeklyQuestionsPage() {
  const search: Filters = route.useSearch();
  const navigate = route.useNavigate();
  const list = useWeeklyQuestions();
  const [dialog, setDialog] = React.useState<'add' | 'paste' | null>(null);
  // Typed here, so a space at the end isn't trimmed away by the URL while typing.
  const [term, setTerm] = React.useState(search.q ?? '');
  const set = (patch: Filters) => void navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true });
  const data = list.data;

  return (
    <>
      <PageHeader
        title="Weekly questions"
        description="The questions couples get in One question a week. A question reaches the app only while it is on."
        meta={
          data && (
            <>
              <Badge variant="secondary">{data.counts.live} on</Badge>
              <Badge variant="outline">{data.counts.off} off</Badge>
            </>
          )
        }
        actions={
          <Can perm="content.edit">
            <Button variant="outline" disabled={!data} onClick={() => setDialog('paste')}>
              <ClipboardPasteIcon />
              Paste many
            </Button>
            <Button disabled={!data} onClick={() => setDialog('add')}>
              <PlusIcon />
              Add question
            </Button>
          </Can>
        }
      />
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="wq-search">Search</Label>
          <Input
            id="wq-search"
            type="search"
            className="w-64"
            placeholder="Words in a question"
            value={term}
            onChange={(e) => {
              setTerm(e.target.value);
              set({ q: e.target.value.trim() || undefined });
            }}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="wq-group">Group</Label>
          <NativeSelect
            id="wq-group"
            value={search.group ?? ''}
            onChange={(e) => set({ group: (e.target.value || undefined) as QuestionGroup | undefined })}
          >
            <NativeSelectOption value="">All groups</NativeSelectOption>
            {(data?.groups ?? []).map((g) => (
              <NativeSelectOption key={g.key} value={g.key}>
                {g.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="wq-show">Show</Label>
          <NativeSelect
            id="wq-show"
            value={search.show ?? ''}
            onChange={(e) => set({ show: (e.target.value || undefined) as Filters['show'] })}
          >
            <NativeSelectOption value="">On and off</NativeSelectOption>
            <NativeSelectOption value="on">On</NativeSelectOption>
            <NativeSelectOption value="off">Off</NativeSelectOption>
          </NativeSelect>
        </div>
      </div>
      {list.isPending ? (
        <Skeleton className="h-64 w-full" />
      ) : !data ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : (
        <Groups list={data} filters={{ ...search, q: term }} />
      )}
      {data && dialog === 'add' && (
        <QuestionFormDialog open onOpenChange={(o) => !o && setDialog(null)} list={data} group={search.group} />
      )}
      {data && dialog === 'paste' && (
        <PasteQuestionsDialog open onOpenChange={(o) => !o && setDialog(null)} list={data} group={search.group} />
      )}
    </>
  );
}

function Groups({ list, filters }: { list: WeeklyQuestionList; filters: Filters }) {
  const term = textKey(filters.q ?? '');
  const shown = list.questions.filter(
    (q) =>
      (!filters.group || q.group === filters.group) &&
      (!filters.show || q.active === (filters.show === 'on')) &&
      (!term || textKey(q.text).includes(term)),
  );
  if (!shown.length)
    return <EmptyState title="No questions match" description="Change the search or the filters above." />;
  return (
    <>
      {list.groups.map((g) => {
        const rows = shown.filter((q) => q.group === g.key);
        return rows.length ? <GroupTable key={g.key} group={g} rows={rows} list={list} /> : null;
      })}
    </>
  );
}

function GroupTable({
  group,
  rows,
  list,
}: {
  group: WeeklyQuestionGroup;
  rows: WeeklyQuestion[];
  list: WeeklyQuestionList;
}) {
  const id = `wq-${group.key}`;
  const canEdit = useCan('content.edit');
  const canDelete = useCan('content.delete');
  const canChange = canEdit || canDelete;
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h2 id={id} className="text-base font-semibold">
          {group.label}
        </h2>
        <p className="text-sm text-muted-foreground">{groupRules(group)}</p>
      </div>
      <Table aria-labelledby={id}>
        <TableHeader>
          <TableRow>
            <TableHead>Question</TableHead>
            <TableHead className="w-56">Who sees it</TableHead>
            <TableHead className="w-24">In the app</TableHead>
            {canChange && <TableHead className="w-28 text-right">Change</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((q) => (
            <TableRow key={q.key} data-testid={`question-${q.key}`}>
              <TableCell className="whitespace-normal">
                <span className="mr-2">{q.text}</span>
                {q.source === 'built-in' && <Badge variant="outline">Built-in</Badge>}
              </TableCell>
              <TableCell className="whitespace-normal text-muted-foreground">{audienceLabel(q.only)}</TableCell>
              <TableCell>
                <OnSwitch question={q} />
              </TableCell>
              {canChange && (
                <TableCell>
                  {q.source === 'panel' && (
                    <div className="flex justify-end gap-1">
                      {canEdit && <EditQuestion question={q} list={list} />}
                      {canDelete && <DeleteQuestion question={q} />}
                    </div>
                  )}
                </TableCell>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </section>
  );
}

/** Turning on asks first (couples see it); turning off does not. */
function OnSwitch({ question: q }: { question: WeeklyQuestion }) {
  const canOn = useCan('content.approve');
  const canOff = useCan('content.unpublish');
  const [asking, setAsking] = React.useState(false);
  const flip = useSwitchQuestion();
  const turn = async (on: boolean) => {
    await flip.mutateAsync({ key: q.key, on });
    toast.success(on ? 'On: couples can get this question now' : 'Off: couples no longer get this question');
  };
  return (
    <>
      <Switch
        checked={q.active}
        disabled={flip.isPending || !(q.active ? canOff : canOn)}
        aria-label={`In the app: ${q.text}`}
        onCheckedChange={(on) => {
          if (on) setAsking(true);
          else void turn(false).catch(() => undefined);
        }}
      />
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title="Turn this question on?"
        description={`“${q.text}” joins One question a week, in ${q.groupLabel}. Who sees it: ${audienceLabel(q.only).toLowerCase()}.`}
        confirmLabel="Turn on"
        onConfirm={() => turn(true)}
      />
    </>
  );
}

function EditQuestion({ question: q, list }: { question: WeeklyQuestion; list: WeeklyQuestionList }) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <Button
        size="icon"
        variant="ghost"
        disabled={q.active}
        title={q.active ? 'Turn it off to edit it' : undefined}
        aria-label={`Edit: ${q.text}`}
        onClick={() => setOpen(true)}
      >
        <PencilIcon />
      </Button>
      {open && <QuestionFormDialog open onOpenChange={setOpen} list={list} question={q} />}
    </>
  );
}

function DeleteQuestion({ question: q }: { question: WeeklyQuestion }) {
  const del = useDeleteQuestion();
  return (
    <ConfirmDialog
      destructive
      title="Delete this question?"
      description={`“${q.text}” is removed for good. Couples who already got it keep it in their past weeks.`}
      confirmLabel="Delete question"
      cancelLabel="Keep it"
      onConfirm={async () => {
        await del.mutateAsync(q.key);
        toast.success('Question deleted');
      }}
      trigger={
        <Button
          size="icon"
          variant="ghost"
          disabled={q.active}
          title={q.active ? 'Turn it off to delete it' : undefined}
          aria-label={`Delete: ${q.text}`}
        >
          <Trash2Icon />
        </Button>
      }
    />
  );
}
