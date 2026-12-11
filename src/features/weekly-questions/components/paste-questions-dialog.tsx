// Paste many weekly questions at once: one a line, all in one group, all or nothing.
import * as React from 'react';
import { toast } from 'sonner';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';
import { errorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useImportQuestions } from '../api/queries';
import { QUESTION_AUDIENCES, type QuestionAudience, type QuestionGroup, type WeeklyQuestionList } from '../api/types';
import { AUDIENCE_LABEL, EVERY_COUPLE, groupRules, IMPORT_MAX, parsePasted, takenTexts } from '../lib/questions';

export function PasteQuestionsDialog({
  open,
  onOpenChange,
  list,
  group: startGroup,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  list: WeeklyQuestionList;
  group?: QuestionGroup;
}) {
  const [pasted, setPasted] = React.useState('');
  const [group, setGroup] = React.useState<QuestionGroup | ''>(startGroup ?? '');
  const [only, setOnly] = React.useState<QuestionAudience | ''>('');
  const add = useImportQuestions();
  const taken = React.useMemo(() => takenTexts(list.questions), [list.questions]);
  const lines = React.useMemo(() => parsePasted(pasted, taken), [pasted, taken]);
  const bad = lines.filter((l) => l.problem).length;
  const tooMany = lines.length > IMPORT_MAX;
  const ready = !!group && lines.length > 0 && !bad && !tooMany;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready || !group) return;
    try {
      const { created } = await add.mutateAsync(lines.map((l) => ({ group, text: l.text, only: only || null })));
      toast.success(
        created.length === 1
          ? 'Added 1 question. It is off until it is turned on.'
          : `Added ${created.length} questions. They are off until they are turned on.`,
      );
      onOpenChange(false);
    } catch {
      // Shown in the dialog; what was pasted stays.
    }
  };

  const summary = tooMany
    ? `${lines.length} questions: at most ${IMPORT_MAX} at a time.`
    : bad
      ? `${bad} of ${lines.length} to fix.`
      : `${lines.length === 1 ? '1 question' : `${lines.length} questions`}, ${group ? 'ready to add' : 'choose a group'}.`;

  return (
    <Dialog open={open} onOpenChange={(v) => !add.isPending && onOpenChange(v)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <form onSubmit={(e) => void submit(e)} className="flex min-w-0 flex-col gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>Paste many questions</DialogTitle>
            <DialogDescription>
              One question a line, up to {IMPORT_MAX}. They start off. If one line is wrong, nothing is added.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="paste-group">Group</Label>
              <NativeSelect
                id="paste-group"
                value={group}
                onChange={(e) => setGroup(e.target.value as QuestionGroup | '')}
              >
                <NativeSelectOption value="">Choose</NativeSelectOption>
                {list.groups.map((g) => (
                  <NativeSelectOption key={g.key} value={g.key}>
                    {g.label} ({groupRules(g)})
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="paste-only">Who sees them</Label>
              <NativeSelect
                id="paste-only"
                value={only}
                onChange={(e) => setOnly(e.target.value as QuestionAudience | '')}
              >
                <NativeSelectOption value="">{EVERY_COUPLE}</NativeSelectOption>
                {QUESTION_AUDIENCES.map((a) => (
                  <NativeSelectOption key={a} value={a}>
                    {AUDIENCE_LABEL[a]}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="paste-text">Questions</Label>
            <Textarea
              id="paste-text"
              rows={6}
              value={pasted}
              onChange={(e) => setPasted(e.target.value)}
              placeholder={'What made you laugh this week?\nWhat are you looking forward to?'}
            />
          </div>
          {lines.length > 0 && (
            <div className="flex flex-col gap-2">
              <p className={cn('text-sm', bad || tooMany ? 'text-destructive' : 'text-muted-foreground')}>{summary}</p>
              <ol aria-label="Preview" className="max-h-48 overflow-y-auto rounded-md border text-sm">
                {lines.map((l, i) => (
                  <li key={i} className="flex gap-2 border-b px-3 py-1.5 last:border-b-0">
                    <span className="w-6 shrink-0 text-right text-muted-foreground tabular-nums">{i + 1}</span>
                    <span className="min-w-0 flex-1 break-words">
                      {l.text}
                      {l.problem && <span className="block text-xs text-destructive">{l.problem}</span>}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          )}
          {add.error && (
            <Alert variant="destructive">
              <AlertTitle>Nothing was added</AlertTitle>
              <AlertDescription>{errorMessage(add.error)}</AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={add.isPending}>
              Cancel
            </Button>
            <Button type="submit" disabled={!ready || add.isPending}>
              {add.isPending ? 'Working…' : lines.length > 1 ? `Add ${lines.length} questions` : 'Add questions'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
