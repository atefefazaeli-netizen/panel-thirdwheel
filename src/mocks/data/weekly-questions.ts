// Mock weekly question bank: two built-in questions a group and one panel question that is off.
import {
  QUESTION_GROUPS,
  type QuestionAudience,
  type QuestionGroup,
  type WeeklyQuestion,
  type WeeklyQuestionGroup,
} from '@/features/weekly-questions/api/types';

export interface WeeklyQuestionsState {
  questions: WeeklyQuestion[];
}

const g = (
  key: QuestionGroup,
  label: string,
  hint: string,
  rest: Partial<WeeklyQuestionGroup> = {},
): WeeklyQuestionGroup => ({ key, label, hint, depth: 'light', minStage: 'new', unlockAfterDays: 0, ...rest });

/** The server's GROUP_META (us/questions/domain/question-bank.ts). */
export const WEEKLY_GROUPS: WeeklyQuestionGroup[] = [
  g('appreciation', 'Appreciation', 'A chance to notice a small moment that mattered.'),
  g('know_me', 'Know me', 'A way to catch up on what’s new inside.'),
  g('feeling_close', 'Feeling close', 'A small step toward feeling seen.'),
  g('dreams', 'Dreams', 'Room to dream out loud, together.', { depth: 'deep', unlockAfterDays: 7 }),
  g('repair', 'Repair', 'A gentle way to clear the air.', {
    depth: 'deep',
    minStage: 'established',
    unlockAfterDays: 7,
  }),
  g('closeness_fun', 'Closeness & fun', 'A reason to laugh and try something new.'),
];
export const groupLabelOf = (key: QuestionGroup) => WEEKLY_GROUPS.find((x) => x.key === key)!.label;

const row = (
  key: string,
  group: QuestionGroup,
  order: number,
  text: string,
  only: QuestionAudience | null = null,
): WeeklyQuestion => {
  const panel = key.startsWith('panel_');
  return {
    key,
    group,
    groupLabel: groupLabelOf(group),
    text,
    only,
    active: !panel,
    source: panel ? 'panel' : 'built-in',
    order,
    updatedAt: null,
  };
};

export const seedWeeklyQuestions = (): WeeklyQuestionsState => ({
  questions: [
    ...QUESTION_GROUPS.flatMap((group) =>
      [1, 2].map((n) => row(`${group}_${n}`, group, n, `Sample ${groupLabelOf(group)} question ${n}?`)),
    ),
    row('extra_long_1', 'know_me', 101, 'What’s something from your day you wish I’d seen?', 'long_distance'),
    row('panel_0123456789ab', 'know_me', 1000, 'Sample panel question that is off?'),
  ],
});
