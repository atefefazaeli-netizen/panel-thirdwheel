import { useFormContext, useWatch } from 'react-hook-form';
import type { ContentSnapshot } from '../api/types';
import {
  checkLimits,
  gateLimits,
  templateOf,
  type ContentLimitsSpec,
  type FieldLimit,
  type GatedIssue,
  type TemplateLimits,
} from '../lib/limits';
import { formToSnapshot, type EditorValues } from '../schemas/editor';

/**
 * The fields a template's form shows: the shared detail page's (the description) on quiz and game
 * boards, then the board's own, all from the spec. A non-quiz item has no required description.
 */
export function templateFields(spec: ContentLimitsSpec, t: TemplateLimits, pillar: string): FieldLimit[] {
  const detail =
    t.row === 'quiz' || t.row === 'games'
      ? (templateOf(spec, 'detail-page')?.fields ?? []).filter(
          (f) =>
            (pillar === 'quiz' || !(f.rule === 'required' && f.strict)) &&
            // The server checks "a number is the card count" on quiz boards only.
            (t.row === 'quiz' || f.rule !== 'number-matches-count'),
        )
      : [];
  const own = [...t.fields];
  // The server's save rules (ADMIN_API.md › Content › Validation) need a title on every step; a
  // template that lists steps by their text alone still gets the title field, right before it.
  const stepText = own.findIndex((f) => f.field.startsWith('body.steps[].'));
  if (stepText >= 0 && !own.some((f) => f.field === 'body.steps[].title'))
    own.splice(stepText, 0, {
      field: 'body.steps[].title',
      label: 'Step title',
      rule: 'required',
      severity: 'error',
      figma: 'Saving needs it (step title 1 to 200 characters)',
    });
  // Owner, 30 Nov: each Never have I ever statement can name its own two answers ("I’d keep it" /
  // "I’d find the owner"); left empty, the app's Never / I have. Optional, both or neither; the app
  // shows them once it reads them (docs/CONTENT_ENTRY_SERVER_NEEDS.md › 11).
  // Owner, 2 Dec: and a small top line. A server whose limits list doesn't name them yet still stores them.
  if (t.template === 'never-have-i-ever') {
    const missing = NH_ANSWER_FIELDS.filter((x) => !own.some((f) => f.field === x.field));
    const at = own.findIndex((f) => f.field === `${NH_STATEMENTS}[].q`);
    if (missing.length) own.splice(at < 0 ? own.length : at + 1, 0, ...missing);
  }
  return [...detail, ...own];
}

const NH_STATEMENTS = 'body.deck.statements';
/** The per-statement answers and top line: the panel's own fields until the server's limits list names them. */
export const NH_ANSWER_FIELDS: FieldLimit[] = [
  {
    field: `${NH_STATEMENTS}[].left`,
    label: 'Swipe left answer (empty: Never)',
    rule: 'one-line',
    severity: 'advice',
    optional: true,
    figma: 'Owner, 30 Nov: this statement’s left answer',
  },
  {
    field: `${NH_STATEMENTS}[].right`,
    label: 'Swipe right answer (empty: I have)',
    rule: 'one-line',
    severity: 'advice',
    optional: true,
    figma: 'Owner, 30 Nov: this statement’s right answer',
  },
  {
    field: `${NH_STATEMENTS}[].overline`,
    label: 'Top line',
    rule: 'one-line',
    severity: 'advice',
    optional: true,
    figma: 'Owner, 2 Dec: a small line above the statement',
  },
];

/** The draft's issues while typing, gated against live like approve does. */
export function useTemplateIssues(
  spec: ContentLimitsSpec,
  t: TemplateLimits,
  pillar: string,
  live: ContentSnapshot | null,
): { issues: GatedIssue[]; snapshot: ContentSnapshot } {
  const { control, getValues } = useFormContext<EditorValues>();
  useWatch({ control }); // re-check on every change
  const snapshot = formToSnapshot(getValues());
  const draft = checkLimits(spec, pillar, t.template, snapshot);
  const liveCheck = live ? checkLimits(spec, pillar, t.template, live) : null;
  return { issues: gateLimits(draft, liveCheck), snapshot };
}
