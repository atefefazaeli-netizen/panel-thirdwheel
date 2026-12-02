import { zodResolver } from '@hookform/resolvers/zod';
import * as React from 'react';
import { useForm, useFormState } from 'react-hook-form';
import type { ContentItem, ContentSnapshot } from '../api/types';
import { upgradeShapes } from '../lib/shapes';
import { boardOf, templateOf, type ContentLimitsSpec, type TemplateLimits } from '../lib/limits';
import { editorSchema, snapshotToForm, type EditorValues } from '../schemas/editor';

const EMPTY: ContentSnapshot = { catalog: { title: '' }, body: {} };

/** The snapshot the editor starts from: the draft when there is one, else live. */
export const editableSnapshot = (item: ContentItem): ContentSnapshot => item.draft?.snapshot ?? item.live ?? EMPTY;

/**
 * The template (board) an item plays: the server's `limits.template`, else the same rule worked out
 * here. Null when it fits no board of the spec (a quiz on no board reads `detail-page`: no board).
 */
export function itemTemplate(item: ContentItem, spec: ContentLimitsSpec | undefined): TemplateLimits | null {
  const key = item.limits?.template ?? boardOf(item, editableSnapshot(item));
  const t = templateOf(spec, key);
  return t?.kind === 'board' ? t : null;
}

/** The editor's starting values for an item: template mode when it plays a board. */
export function editorValues(item: ContentItem, spec: ContentLimitsSpec | undefined) {
  // Owner, 2 Dec: an older live deck opens in the Batch 1 shape (the server converts drafts only).
  const v = snapshotToForm(upgradeShapes(editableSnapshot(item)));
  const t = itemTemplate(item, spec);
  // An existing item keeps its own markers exactly as they are (no recipe rewrites them).
  return t ? { ...v, template: t.template, recipe: null } : v;
}

/**
 * One React Hook Form over the whole snapshot, based on one revision of the item (`baseRev`, sent as
 * `expectedRev` on every write). A newer server copy replaces the form only while there are no
 * unsaved edits; with edits the form is `stale` and keeps them (the page shows the conflict). Call
 * `resetTo(item)` after this screen's own writes and to load the latest on purpose; wrap writes in
 * `setWriting` so the cache update they cause does not read as someone else's change.
 */
export function useContentEditor(item: ContentItem, spec?: ContentLimitsSpec) {
  const schema = React.useMemo(() => editorSchema(item.kind), [item.kind]);
  const form = useForm<EditorValues>({
    resolver: zodResolver(schema),
    defaultValues: editorValues(item, spec),
    mode: 'onChange',
  });
  const { isDirty } = useFormState({ control: form.control });
  const [base, setBase] = React.useState(() => ({ rev: item.rev, item }));
  const [conflict, setConflict] = React.useState(false);
  const [writing, setWriting] = React.useState(false);

  // A newer server copy and a clean form: take it (state adjusted while rendering, not in an effect).
  if (item.rev !== base.rev && !isDirty && !writing && !conflict) setBase({ rev: item.rev, item });

  // The form follows the base it is built on.
  React.useEffect(() => {
    form.reset(editorValues(base.item, spec));
  }, [base, form, spec]);

  const resetTo = React.useCallback((next: ContentItem) => {
    setBase({ rev: next.rev, item: next });
    setConflict(false);
  }, []);

  const stale = conflict || (item.rev !== base.rev && isDirty && !writing);
  return { form, baseRev: base.rev, stale, markConflict: () => setConflict(true), resetTo, setWriting };
}
