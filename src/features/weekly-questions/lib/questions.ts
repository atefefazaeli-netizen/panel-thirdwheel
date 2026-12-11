// The rules of a weekly question, as the server checks them (backend us/questions/domain/bank-admin.ts).
import type { QuestionAudience, WeeklyQuestion, WeeklyQuestionGroup } from '../api/types';

export const QUESTION_TEXT_MAX = 140;
export const IMPORT_MAX = 100;

export const AUDIENCE_LABEL: Record<QuestionAudience, string> = {
  kids_home: 'Couples with kids at home',
  long_distance: 'Long-distance couples',
  blended: 'Blended families',
};
export const EVERY_COUPLE = 'Every couple';
export const audienceLabel = (only: QuestionAudience | null) => (only ? AUDIENCE_LABEL[only] : EVERY_COUPLE);

/** Two texts are the same question ignoring letter case, curly quotes and spacing. */
export const textKey = (text: string): string =>
  text.trim().toLocaleLowerCase('en').replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ');

/** The text of every question except `exceptKey`, for the duplicate check. */
export const takenTexts = (questions: readonly WeeklyQuestion[], exceptKey?: string): Set<string> =>
  new Set(questions.filter((q) => q.key !== exceptKey).map((q) => textKey(q.text)));

/** What is wrong with a question's text, or null. */
export function textProblem(text: string, taken: ReadonlySet<string>): string | null {
  const t = text.trim();
  if (!t) return 'Write the question.';
  if (/[\r\n]/.test(t)) return 'Keep it on one line.';
  if (t.length > QUESTION_TEXT_MAX) return `At most ${QUESTION_TEXT_MAX} characters (this has ${t.length}).`;
  if (taken.has(textKey(t))) return 'This question is already in the list.';
  return null;
}

export interface PastedLine {
  text: string;
  problem: string | null;
}

/** Pasted text as questions: one a line, empty lines dropped, list bullets and numbers taken off. */
export function parsePasted(pasted: string, taken: ReadonlySet<string>): PastedLine[] {
  const seen = new Set<string>();
  return pasted
    .split(/\r\n|\r|\n/)
    .map((l) => l.replace(/^\s*(?:[-*•–]|\d{1,3}[.)])\s+/, '').trim())
    .filter(Boolean)
    .map((text) => {
      const key = textKey(text);
      const problem = textProblem(text, taken) ?? (seen.has(key) ? 'Twice in this list.' : null);
      seen.add(key);
      return { text, problem };
    });
}

/** The rules of a group, in words ("Deep · after 7 days of answering · not for new couples"). */
export function groupRules(g: WeeklyQuestionGroup): string {
  return [
    g.depth === 'deep' ? 'Deep' : 'Light',
    g.unlockAfterDays > 0 ? `after ${g.unlockAfterDays} days of answering` : null,
    g.minStage !== 'new' ? 'not for new couples' : null,
  ]
    .filter(Boolean)
    .join(' · ');
}
