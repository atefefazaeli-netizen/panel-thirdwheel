// Add or edit one weekly question.
import * as React from 'react';
import { toast } from 'sonner';
import { z } from 'zod';
import { FormDialog } from '@/components/shared';
import { FormFieldSelect, FormFieldTextarea } from '@/components/shared/form-fields';
import { useAddQuestion, useEditQuestion } from '../api/queries';
import {
  QUESTION_AUDIENCES,
  QUESTION_GROUPS,
  type QuestionGroup,
  type WeeklyQuestion,
  type WeeklyQuestionInput,
  type WeeklyQuestionList,
} from '../api/types';
import { AUDIENCE_LABEL, EVERY_COUPLE, groupRules, QUESTION_TEXT_MAX, takenTexts, textProblem } from '../lib/questions';

const AUDIENCE_OPTIONS = QUESTION_AUDIENCES.map((value) => ({ value, label: AUDIENCE_LABEL[value] }));

export function QuestionFormDialog({
  open,
  onOpenChange,
  list,
  question,
  group,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  list: WeeklyQuestionList;
  /** Edit this one; without it a new question is added. */
  question?: WeeklyQuestion;
  /** The group a new question starts in. */
  group?: QuestionGroup;
}) {
  const add = useAddQuestion();
  const edit = useEditQuestion();
  const taken = React.useMemo(() => takenTexts(list.questions, question?.key), [list.questions, question?.key]);
  const schema = React.useMemo(
    () =>
      z.object({
        group: z.enum(QUESTION_GROUPS, { message: 'Choose a group.' }),
        text: z.string().superRefine((v, ctx) => {
          const problem = textProblem(v, taken);
          if (problem) ctx.addIssue({ code: 'custom', message: problem });
        }),
        only: z.enum(QUESTION_AUDIENCES).nullable(),
      }),
    [taken],
  );
  return (
    <FormDialog<WeeklyQuestionInput>
      open={open}
      onOpenChange={onOpenChange}
      title={question ? 'Edit question' : 'Add a question'}
      description={
        question
          ? 'It is off, so no one sees the change until it is turned on.'
          : 'It starts off. Turn it on in the list when it is ready for the app.'
      }
      schema={schema}
      defaultValues={{ group: question?.group ?? group, text: question?.text ?? '', only: question?.only ?? null }}
      submitLabel={question ? 'Save' : 'Add question'}
      onSubmit={async (v) => {
        const input = { ...v, text: v.text.trim() };
        if (question) {
          await edit.mutateAsync({ key: question.key, patch: input });
          toast.success('Question saved');
        } else {
          await add.mutateAsync(input);
          toast.success('Question added. It is off until it is turned on.');
        }
      }}
    >
      {(form) => (
        <>
          <FormFieldTextarea
            control={form.control}
            name="text"
            label="Question"
            placeholder="e.g. What made you laugh this week?"
            rows={2}
            maxLength={QUESTION_TEXT_MAX}
          />
          <FormFieldSelect
            control={form.control}
            name="group"
            label="Group"
            options={list.groups.map((g) => ({ value: g.key, label: `${g.label} (${groupRules(g)})` }))}
          />
          <FormFieldSelect
            control={form.control}
            name="only"
            label="Who sees it"
            noneLabel={EVERY_COUPLE}
            options={AUDIENCE_OPTIONS}
          />
        </>
      )}
    </FormDialog>
  );
}
