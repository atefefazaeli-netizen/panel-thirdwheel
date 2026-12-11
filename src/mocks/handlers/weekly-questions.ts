// The weekly question routes (backend us/questions/question-bank-admin.controller.ts): same
// permissions, checks and codes.
import { http, HttpResponse } from 'msw';
import {
  QUESTION_AUDIENCES,
  QUESTION_GROUPS,
  type QuestionAudience,
  type QuestionGroup,
  type WeeklyQuestion,
} from '@/features/weekly-questions/api/types';
import { IMPORT_MAX, QUESTION_TEXT_MAX, textKey } from '@/features/weekly-questions/lib/questions';
import { groupLabelOf, WEEKLY_GROUPS } from '../data/weekly-questions';
import { db, recordAudit } from '../db';
import { guard } from '../session';
import { apiError, nowIso, p, readJson } from '../utils';

interface Input {
  group?: unknown;
  text?: unknown;
  only?: unknown;
}
type Actor = Parameters<typeof recordAudit>[0];

const bank = () => db().weeklyQuestions.questions;
const find = (key: unknown) => bank().find((q) => q.key === String(key));
const invalid = (details: string[]) => apiError(400, 'This question is not valid.', 'INVALID_QUESTION', { details });
const taken = (details: string[]) =>
  apiError(409, 'That question is already in the bank.', 'QUESTION_TAKEN', { details });
const missing = () => apiError(404, 'No such question.', 'QUESTION_NOT_FOUND');
const live = () =>
  apiError(409, 'This question is live. Switch it off first, then edit or delete it.', 'QUESTION_LIVE');
const builtIn = () =>
  apiError(409, 'Built-in questions can be switched off, not edited or deleted.', 'BUILT_IN_QUESTION');

function problems(q: Input, partial = false): string[] {
  const out: string[] = [];
  if ((!partial || q.group !== undefined) && !QUESTION_GROUPS.includes(q.group as QuestionGroup))
    out.push(`group: one of ${QUESTION_GROUPS.join(', ')}`);
  if (!partial || q.text !== undefined) {
    const t = typeof q.text === 'string' ? q.text.trim() : '';
    if (!t || t.length > QUESTION_TEXT_MAX || /[\r\n]/.test(String(q.text)))
      out.push(`text: 1 to ${QUESTION_TEXT_MAX} characters, one line`);
  }
  if (q.only !== undefined && q.only !== null && !QUESTION_AUDIENCES.includes(q.only as QuestionAudience))
    out.push(`only: null or one of ${QUESTION_AUDIENCES.join(', ')}`);
  return out;
}

const changed = (me: Actor, action: string, key: string, meta: Record<string, unknown>) =>
  recordAudit(me, `weekly-question.${action}`, `weekly-question:${key}`, meta);

let seq = 0;
type Added = { ok: true; rows: WeeklyQuestion[] } | { ok: false; refusal: ReturnType<typeof invalid> };

/** Checks the whole list first: one bad row and nothing is added. */
function add(me: Actor, list: Input[], many: boolean): Added {
  const at = (i: number, s: string) => (many ? `questions[${i}].${s}` : s);
  const bad = list.flatMap((q, i) => problems(q).map((s) => at(i, s)));
  if (bad.length) return { ok: false, refusal: invalid(bad) };
  const seen = new Set(bank().map((q) => textKey(q.text)));
  const dupes = list.flatMap((q, i) => {
    const key = textKey(String(q.text));
    const dupe = seen.has(key);
    seen.add(key);
    return dupe ? [at(i, 'text: already in the bank')] : [];
  });
  if (dupes.length) return { ok: false, refusal: taken(dupes) };
  const rows = list.map((q): WeeklyQuestion => {
    seq += 1;
    const group = q.group as QuestionGroup;
    return {
      key: `panel_${seq.toString(16).padStart(12, '0')}`,
      group,
      groupLabel: groupLabelOf(group),
      text: String(q.text).trim(),
      only: (q.only as QuestionAudience | null | undefined) ?? null,
      active: false,
      source: 'panel',
      order: 1000 + seq,
      updatedAt: nowIso(),
    };
  });
  bank().push(...rows);
  for (const r of rows) changed(me, 'create', r.key, { group: r.group });
  return { ok: true, rows };
}

function setActive(me: Actor, key: unknown, on: boolean) {
  const q = find(key);
  if (!q) return missing();
  q.active = on;
  q.updatedAt = nowIso();
  changed(me, on ? 'publish' : 'unpublish', q.key, { group: q.group });
  return HttpResponse.json(q);
}

export const weeklyQuestionsHandlers = [
  http.get(p('admin/weekly-questions'), ({ request }) =>
    guard(request, 'content.read', () => {
      const rank = (q: WeeklyQuestion) => QUESTION_GROUPS.indexOf(q.group);
      const questions = [...bank()].sort((a, b) => rank(a) - rank(b) || a.order - b.order);
      const on = questions.filter((q) => q.active).length;
      return HttpResponse.json({
        groups: WEEKLY_GROUPS,
        questions,
        counts: { total: questions.length, live: on, off: questions.length - on },
      });
    }),
  ),
  http.post(p('admin/weekly-questions'), ({ request }) =>
    guard(request, 'content.edit', async (me) => {
      const out = add(me, [await readJson<Input>(request)], false);
      return out.ok ? HttpResponse.json(out.rows[0], { status: 201 }) : out.refusal;
    }),
  ),
  http.post(p('admin/weekly-questions/import'), ({ request }) =>
    guard(request, 'content.edit', async (me) => {
      const { questions } = await readJson<{ questions?: Input[] }>(request);
      if (!Array.isArray(questions) || !questions.length || questions.length > IMPORT_MAX)
        return invalid([`questions: 1 to ${IMPORT_MAX}`]);
      const out = add(me, questions, true);
      return out.ok ? HttpResponse.json({ created: out.rows }, { status: 201 }) : out.refusal;
    }),
  ),
  http.patch(p('admin/weekly-questions/:key'), ({ request, params }) =>
    guard(request, 'content.edit', async (me) => {
      const q = find(params.key);
      if (!q) return missing();
      if (q.source === 'built-in') return builtIn();
      if (q.active) return live();
      const patch = await readJson<Input>(request);
      const bad = problems(patch, true);
      if (bad.length) return invalid(bad);
      if (patch.text !== undefined) {
        const key = textKey(String(patch.text));
        if (bank().some((x) => x !== q && textKey(x.text) === key)) return taken(['text: already in the bank']);
        q.text = String(patch.text).trim();
      }
      if (patch.group !== undefined) {
        q.group = patch.group as QuestionGroup;
        q.groupLabel = groupLabelOf(q.group);
      }
      if (patch.only !== undefined) q.only = patch.only as QuestionAudience | null;
      q.updatedAt = nowIso();
      changed(me, 'update', q.key, { fields: Object.keys(patch) });
      return HttpResponse.json(q);
    }),
  ),
  http.post(p('admin/weekly-questions/:key/publish'), ({ request, params }) =>
    guard(request, 'content.approve', (me) => setActive(me, params.key, true)),
  ),
  http.post(p('admin/weekly-questions/:key/unpublish'), ({ request, params }) =>
    guard(request, 'content.unpublish', (me) => setActive(me, params.key, false)),
  ),
  http.delete(p('admin/weekly-questions/:key'), ({ request, params }) =>
    guard(request, 'content.delete', (me) => {
      const q = find(params.key);
      if (!q) return missing();
      if (q.source === 'built-in') return builtIn();
      if (q.active) return live();
      db().weeklyQuestions.questions = bank().filter((x) => x !== q);
      changed(me, 'delete', q.key, { group: q.group });
      return new HttpResponse(null, { status: 204 });
    }),
  ),
];
