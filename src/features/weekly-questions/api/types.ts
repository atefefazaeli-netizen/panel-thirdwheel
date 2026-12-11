// DTOs for the weekly questions (backend question-bank-admin.service.ts, ADMIN_API.md › Weekly questions).

export const QUESTION_GROUPS = [
  'appreciation',
  'know_me',
  'feeling_close',
  'dreams',
  'repair',
  'closeness_fun',
] as const;
export type QuestionGroup = (typeof QUESTION_GROUPS)[number];

/** Shown only to couples in this situation; null = every couple. */
export const QUESTION_AUDIENCES = ['kids_home', 'long_distance', 'blended'] as const;
export type QuestionAudience = (typeof QUESTION_AUDIENCES)[number];

export interface WeeklyQuestion {
  key: string;
  group: QuestionGroup;
  groupLabel: string;
  text: string;
  only: QuestionAudience | null;
  /** On: in the app. */
  active: boolean;
  /** `built-in`: ships with the app (on and off only); `panel`: made here. */
  source: 'built-in' | 'panel';
  order: number;
  updatedAt: string | null;
}

/** A group with the rules the app applies to its questions. */
export interface WeeklyQuestionGroup {
  key: QuestionGroup;
  label: string;
  depth: string;
  minStage: string;
  unlockAfterDays: number;
  hint: string;
}

export interface WeeklyQuestionList {
  groups: WeeklyQuestionGroup[];
  questions: WeeklyQuestion[];
  counts: { total: number; live: number; off: number };
}

export interface WeeklyQuestionInput {
  group: QuestionGroup;
  text: string;
  only: QuestionAudience | null;
}
