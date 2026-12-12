import {
  ArrowDownIcon,
  ArrowUpIcon,
  CircleAlertIcon,
  InfoIcon,
  LightbulbIcon,
  PlusIcon,
  Trash2Icon,
} from 'lucide-react';
import * as React from 'react';
import { useFormContext, useFormState, useWatch, type FieldErrors } from 'react-hook-form';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { onlyList, type ContentSnapshot } from '../api/types';
import {
  concrete,
  countHint,
  dropWhenOff,
  emptyEntry,
  getAt,
  hasSkinChoice,
  isSpicy,
  issuesByPath,
  lengthHint,
  playsLight,
  MODE_LABEL,
  pathKeys,
  setAt,
  settingHint,
  templateForm,
  type ContentLimitsSpec,
  type FieldLimit,
  type FormNode,
  type GatedIssue,
  type TemplateLimits,
} from '../lib/limits';
import { entryTemplateOf, pasteLines } from '../lib/entry';
import { templateFields, useTemplateIssues } from '../hooks/use-template-issues';
import { answerPairIssues, slotsSentenceIssues, type EditorValues } from '../schemas/editor';
import {
  SLOTS_DEFAULT,
  SLOTS_SENTENCE_MAX,
  SLOTS_SENTENCE_PATH,
  sentenceToShown,
  sentenceToStored,
  slotsLine,
} from '../lib/slots';

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v);

interface Ctx {
  root: Json;
  /** Save rules checked while typing (the form's own validation only runs on save). */
  typing: Map<string, string>;
  byPath: Map<string, GatedIssue[]>;
  errors: FieldErrors<EditorValues>;
  readOnly: boolean;
  set: (path: string, value: unknown) => void;
  /** Sets a choice, then clears the fields its new value hides (`when`). */
  choose: (path: string, value: string) => void;
}

/** The base-validation message react-hook-form holds for `raw.<path>`, if any. */
function rawError(errors: FieldErrors<EditorValues>, path: string): string | null {
  const keys = pathKeys(path);
  if (keys[0] !== 'body') return null;
  let cur: unknown = errors.raw;
  for (const k of keys.slice(1))
    cur = isObj(cur) || Array.isArray(cur) ? (cur as Record<string | number, unknown>)[k] : undefined;
  const msg = isObj(cur) ? cur.message : undefined;
  return typeof msg === 'string' ? msg : null;
}

function IssueLine({ issue }: { issue: GatedIssue }) {
  const error = issue.severity === 'error';
  return (
    <p
      className={cn(
        'flex items-start gap-1.5 text-xs',
        error && issue.blocksApprove ? 'text-destructive' : error ? 'text-muted-foreground' : 'text-warning',
      )}
    >
      {error ? (
        <CircleAlertIcon className="mt-0.5 size-3.5 shrink-0" />
      ) : (
        <LightbulbIcon className="mt-0.5 size-3.5 shrink-0" />
      )}
      <span>
        {issue.message}{' '}
        <span className="font-medium">
          {error ? (issue.blocksApprove ? '(blocks approval)' : '(live has this too: won’t block)') : '(advice)'}
        </span>
      </span>
    </p>
  );
}

function Issues({ ctx, path, extra }: { ctx: Ctx; path: string; extra?: string | null }) {
  const list = ctx.byPath.get(path) ?? [];
  if (!list.length && !extra) return null;
  return (
    <div className="flex flex-col gap-0.5" data-testid={`issues-${path}`}>
      {extra && <p className="text-xs text-destructive">{extra}</p>}
      {list.map((i, k) => (
        <IssueLine key={k} issue={i} />
      ))}
    </div>
  );
}

const ruleHints = (rules: readonly FieldLimit[]) => {
  const out: string[] = [];
  if (rules.some((r) => r.rule === 'blank')) out.push('Mark the blank with ___ once.');
  if (rules.some((r) => r.rule === 'one-line')) out.push('One line.');
  if (rules.some((r) => r.rule === 'number-matches-count')) out.push('Any number must match the card count.');
  return out.join(' ');
};
const isRequired = (rules: readonly FieldLimit[]) => rules.some((r) => r.rule === 'required' && r.severity === 'error');

function TextNode({
  node,
  indexes,
  ctx,
  label,
}: {
  node: Extract<FormNode, { kind: 'text' }>;
  indexes: number[];
  ctx: Ctx;
  label?: string;
}) {
  const path = concrete(node.path, indexes);
  const value = getAt(ctx.root, pathKeys(path));
  const id = `tf-${path}`;
  const hint = [ruleHints(node.rules), lengthHint(node.rules)].filter(Boolean).join(' ');
  const placeholder = node.rules.find((r) => typeof r.default === 'string')?.default as string | undefined;
  const invalid =
    (ctx.byPath.get(path) ?? []).some((i) => i.severity === 'error') ||
    !!rawError(ctx.errors, path) ||
    ctx.typing.has(path);
  const common = {
    id,
    value: typeof value === 'string' ? value : '',
    readOnly: ctx.readOnly,
    'aria-invalid': invalid,
    placeholder,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => ctx.set(path, e.target.value),
  };
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <Label htmlFor={id}>
        {label ?? node.label}
        {isRequired(node.rules) && <span className="text-destructive"> *</span>}
      </Label>
      {node.multiline ? <Textarea rows={2} {...common} /> : <Input {...common} />}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      <Issues ctx={ctx} path={path} extra={ctx.typing.get(path) ?? rawError(ctx.errors, path)} />
    </div>
  );
}

function NumberNode({
  node,
  indexes,
  ctx,
}: {
  node: Extract<FormNode, { kind: 'number' }>;
  indexes: number[];
  ctx: Ctx;
}) {
  const path = concrete(node.path, indexes);
  const value = getAt(ctx.root, pathKeys(path));
  const id = `tf-${path}`;
  const optional = node.rules.every((r) => r.optional);
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id}>
        {node.label} <span className="font-normal text-muted-foreground">({settingHint(node.rules)})</span>
      </Label>
      <div className="flex items-center gap-2">
        <Input
          id={id}
          type="number"
          inputMode="numeric"
          className="w-28"
          readOnly={ctx.readOnly}
          value={typeof value === 'number' ? String(value) : ''}
          onChange={(e) => ctx.set(path, e.target.value === '' ? undefined : Number(e.target.value))}
        />
        {optional && !ctx.readOnly && typeof value === 'number' && (
          <Button type="button" variant="ghost" size="sm" onClick={() => ctx.set(path, undefined)}>
            {node.path.endsWith('steps[].minutes') ? 'No timer' : 'Use the board’s default'}
          </Button>
        )}
      </div>
      <Issues ctx={ctx} path={path} />
    </div>
  );
}

/** One of a few values (Never have I ever's answers, Partner picks' ending), as buttons. */
function ChoiceNode({
  node,
  indexes,
  ctx,
}: {
  node: Extract<FormNode, { kind: 'choice' }>;
  indexes: number[];
  ctx: Ctx;
}) {
  const path = concrete(node.path, indexes);
  const stored = getAt(ctx.root, pathKeys(path));
  const value = typeof stored === 'string' && stored ? stored : node.default;
  return (
    <div className="flex flex-col gap-1">
      <p className="text-sm font-medium" id={`tf-${path}-label`}>
        {node.label}
        {isRequired(node.rules) && node.default === undefined && <span className="text-destructive"> *</span>}
      </p>
      <div className="flex flex-wrap gap-1" role="radiogroup" aria-labelledby={`tf-${path}-label`}>
        {node.values.map((v, i) => (
          <Button
            key={v}
            type="button"
            size="sm"
            role="radio"
            aria-checked={value === v}
            variant={value === v ? 'default' : 'outline'}
            disabled={ctx.readOnly}
            onClick={() => ctx.choose(path, v)}
          >
            {node.labels[i]}
          </Button>
        ))}
      </div>
      <Issues ctx={ctx} path={path} />
    </div>
  );
}

function FixedNode({
  node,
  indexes,
  ctx,
}: {
  node: Extract<FormNode, { kind: 'fixed' }>;
  indexes: number[];
  ctx: Ctx;
}) {
  const path = concrete(node.path, indexes);
  const issues = ctx.byPath.get(path) ?? [];
  const value = getAt(ctx.root, pathKeys(path));
  return (
    <div className="flex flex-col gap-1">
      <p className="text-sm font-medium">
        {node.label} <span className="font-normal text-muted-foreground">(fixed{node.optional ? ', if set' : ''})</span>
      </p>
      <div className="flex flex-wrap gap-1">
        {node.values.map((v) => (
          <Badge key={v} variant="secondary">
            {v}
          </Badge>
        ))}
      </div>
      {value === undefined && <p className="text-xs text-muted-foreground">Not set: the app uses these.</p>}
      <Issues ctx={ctx} path={path} />
      {issues.length > 0 && !ctx.readOnly && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="w-fit"
          onClick={() => ctx.set(path, node.values.length === 1 ? node.values[0] : [...node.values])}
        >
          Use the fixed set
        </Button>
      )}
    </div>
  );
}

/**
 * A pasted line as a new entry of this list: text entries take the whole line; object entries fill
 * their fields in order, "|" between them, and a list field (Pick one's options) takes the rest.
 */
function pastedEntry(node: Extract<FormNode, { kind: 'list' }>, parts: string[]): unknown {
  if (node.item === 'text') return parts.join(' | ');
  const entry = emptyEntry(node) as Json;
  let at = 0;
  for (const child of node.item) {
    const key = child.path.split('.').pop()!.replace(/\[\]$/, '');
    if (child.kind === 'text') entry[key] = parts[at++] ?? '';
    else if (child.kind === 'number') {
      const n = Number(parts[at++]);
      if (Number.isFinite(n) && parts[at - 1] !== '') entry[key] = n;
    } else if (child.kind === 'list' && child.item === 'text') {
      const rest = parts.slice(at).filter(Boolean);
      at = parts.length;
      const now = Array.isArray(entry[key]) ? (entry[key] as unknown[]) : [];
      entry[key] = rest.length ? [...rest, ...now.slice(rest.length)] : now;
    }
  }
  return entry;
}

/** What one pasted line holds, in field order: "Question | Option 1 | Option 2 | Option 3". */
function pasteShape(node: Extract<FormNode, { kind: 'list' }>): string | null {
  if (node.item === 'text') return node.itemLabel;
  const parts: string[] = [];
  for (const child of node.item) {
    if (child.kind === 'text' || child.kind === 'number') parts.push(child.label);
    else if (child.kind === 'list' && child.item === 'text') {
      parts.push(`${child.itemLabel} 1`, `${child.itemLabel} 2`, '…');
      break;
    } else if (child.kind === 'list') return null;
  }
  return parts.length ? parts.join(' | ') : null;
}

function PasteBox({
  node,
  list,
  max,
  ctx,
  path,
}: {
  node: Extract<FormNode, { kind: 'list' }>;
  list: unknown[];
  max: number | undefined;
  ctx: Ctx;
  path: string;
}) {
  const [text, setText] = React.useState('');
  const shape = pasteShape(node);
  if (!shape) return null;
  const id = `paste-${path}`;
  const room = max === undefined ? Infinity : max - list.length;
  return (
    <details className="rounded-md border border-dashed p-2 text-sm">
      <summary className="cursor-pointer text-xs font-medium">Paste several at once</summary>
      <div className="mt-2 flex flex-col gap-2">
        <Label htmlFor={id} className="text-xs font-normal text-muted-foreground">
          One {node.itemLabel.toLowerCase()} per line{shape.includes('|') ? `, written as: ${shape}` : ''}
        </Label>
        <Textarea id={id} rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder={shape} />
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="w-fit"
          disabled={!text.trim() || room <= 0}
          onClick={() => {
            const lines = pasteLines(text).slice(0, room);
            ctx.set(path, [...list, ...lines.map((parts) => pastedEntry(node, parts))]);
            setText('');
          }}
        >
          Add {Math.min(pasteLines(text).length, room === Infinity ? Number.MAX_SAFE_INTEGER : room) || ''}{' '}
          {node.label.toLowerCase()}
        </Button>
        {Number.isFinite(room) && pasteLines(text).length > room && (
          <p className="text-xs text-warning">
            Only {room} more fit: this list takes at most {max}.
          </p>
        )}
      </div>
    </details>
  );
}

/** The text of a list entry: a string, or the first text key of an object entry (older formats). */
const entryTextKey = (entry: unknown) =>
  isObj(entry)
    ? (['text', 'q', 'prompt', 'answer', 'title'].find((k) => typeof entry[k] === 'string') ?? 'text')
    : null;

function ListNode({ node, indexes, ctx }: { node: Extract<FormNode, { kind: 'list' }>; indexes: number[]; ctx: Ctx }) {
  const path = concrete(node.path, indexes);
  const value = getAt(ctx.root, pathKeys(path));
  const id = `tf-${path}`;
  const issues = ctx.byPath.get(path) ?? [];
  const max = node.rules
    .filter((r) => r.rule === 'count' && r.severity === 'error' && r.max !== undefined)
    .reduce<number | undefined>((m, r) => (m === undefined ? r.max : Math.min(m, r.max!)), undefined);
  const hint = countHint(node.rules);

  // One text where a list goes (Two Truths & a Lie's `prompt`): edit it, or turn it into a list.
  if (typeof value === 'string') {
    return (
      <fieldset className="flex flex-col gap-2 rounded-lg border p-3">
        <legend className="px-1 text-sm font-medium">{node.label}</legend>
        <Input
          aria-label={node.itemLabel}
          value={value}
          readOnly={ctx.readOnly}
          onChange={(e) => ctx.set(path, e.target.value)}
        />
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
        <Issues ctx={ctx} path={path} />
      </fieldset>
    );
  }
  const list = Array.isArray(value) ? value : [];
  const errorOut = issues.some((i) => i.severity === 'error');
  const adviceOut = issues.some((i) => i.severity === 'advice');
  const move = (i: number, d: -1 | 1) => {
    const next = [...list];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    ctx.set(path, next);
  };
  return (
    <fieldset className="flex min-w-0 flex-col gap-2 rounded-lg border p-3" aria-labelledby={`${id}-legend`}>
      <legend id={`${id}-legend`} className="flex flex-wrap items-center gap-2 px-1 text-sm font-medium">
        <span className="capitalize">{node.label}</span>
        <Badge
          variant="outline"
          className={cn(
            errorOut
              ? 'border-destructive text-destructive'
              : adviceOut
                ? 'border-warning'
                : 'border-success text-success',
          )}
          aria-label={`${list.length} ${node.label}`}
        >
          {list.length}
        </Badge>
      </legend>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      <Issues ctx={ctx} path={path} extra={rawError(ctx.errors, path)} />
      <ol className="flex flex-col gap-2">
        {list.map((entry, i) => {
          const name = `${node.itemLabel} ${i + 1}`;
          const skip =
            node.skipWhen && isObj(entry) && entry[node.skipWhen] !== undefined && entry[node.skipWhen] !== null;
          const entryPath = `${path}[${i}]`;
          return (
            <li key={i} className="flex gap-2 rounded-md bg-muted/40 p-2">
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                {node.item === 'text' ? (
                  isObj(entry) ? (
                    <EntryText ctx={ctx} path={`${entryPath}.${entryTextKey(entry)}`} name={name} />
                  ) : (
                    <EntryText ctx={ctx} path={entryPath} name={name} />
                  )
                ) : (
                  <>
                    <p className="text-xs font-medium text-muted-foreground">{name}</p>
                    {node.item.map((child) =>
                      skip && child.rules.some((r) => r.skipWhen) ? (
                        <p key={child.path} className="text-xs text-muted-foreground">
                          This card has a {node.skipWhen}: the app shows its own options.
                        </p>
                      ) : (
                        <NodeView key={child.path} node={child} indexes={[...indexes, i]} ctx={ctx} />
                      ),
                    )}
                  </>
                )}
              </div>
              {!ctx.readOnly && !node.fixedLength && (
                <div className="flex shrink-0 flex-col gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Move ${name} up`}
                    disabled={i === 0}
                    onClick={() => move(i, -1)}
                  >
                    <ArrowUpIcon />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Move ${name} down`}
                    disabled={i === list.length - 1}
                    onClick={() => move(i, 1)}
                  >
                    <ArrowDownIcon />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Remove ${name}`}
                    onClick={() =>
                      ctx.set(
                        path,
                        list.filter((_, k) => k !== i),
                      )
                    }
                  >
                    <Trash2Icon />
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {!ctx.readOnly && !node.fixedLength && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="w-fit"
          disabled={max !== undefined && list.length >= max}
          onClick={() => ctx.set(path, [...list, emptyEntry(node)])}
        >
          <PlusIcon />
          Add {node.itemLabel.toLowerCase()}
        </Button>
      )}
      {!ctx.readOnly && !node.fixedLength && indexes.length === 0 && (
        <PasteBox node={node} list={list} max={max} ctx={ctx} path={path} />
      )}
    </fieldset>
  );
}

function EntryText({ ctx, path, name }: { ctx: Ctx; path: string; name: string }) {
  const value = getAt(ctx.root, pathKeys(path));
  const invalid = (ctx.byPath.get(path) ?? []).some((i) => i.severity === 'error');
  return (
    <>
      <Input
        aria-label={name}
        value={typeof value === 'string' ? value : ''}
        readOnly={ctx.readOnly}
        aria-invalid={invalid}
        onChange={(e) => ctx.set(path, e.target.value)}
      />
      <Issues ctx={ctx} path={path} extra={rawError(ctx.errors, path)} />
    </>
  );
}

/**
 * Slots' result sentence (owner, 7 Dec): typed with {1}, {2} and {3} (one per reel, in order), saved
 * with the app's {move}, {where} and {for}. Blank: the app's own sentence. The example uses each
 * reel's first word.
 */
function SlotsSentenceNode({ node, ctx }: { node: Extract<FormNode, { kind: 'text' }>; ctx: Ctx }) {
  const path = node.path;
  const stored = getAt(ctx.root, pathKeys(path));
  const value = typeof stored === 'string' ? stored : '';
  const reels = getAt(ctx.root, pathKeys('body.deck.reels'));
  const list = Array.isArray(reels) ? reels : [];
  const reel = (i: number) => (isObj(list[i]) ? list[i] : {});
  const label = (i: number) =>
    (typeof reel(i).label === 'string' && (reel(i).label as string).trim()) || `reel ${i + 1}`;
  const first = (i: number) => {
    const w = reel(i).words;
    return (Array.isArray(w) && typeof w[0] === 'string' && w[0].trim()) || label(i);
  };
  const id = `tf-${path}`;
  const problem = ctx.typing.get(path) ?? rawError(ctx.errors, path);
  // The server's limit says the same thing in {move} {where} {for}: show the panel's own line instead,
  // or the limit's in {1} {2} {3}.
  const sentenceCtx: Ctx = {
    ...ctx,
    byPath: new Map(ctx.byPath).set(
      path,
      problem ? [] : (ctx.byPath.get(path) ?? []).map((i) => ({ ...i, message: sentenceToShown(i.message) })),
    ),
  };
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <Label htmlFor={id}>{node.label}</Label>
      <Input
        id={id}
        value={sentenceToShown(value)}
        readOnly={ctx.readOnly}
        aria-invalid={!!problem || (ctx.byPath.get(path) ?? []).some((i) => i.severity === 'error')}
        placeholder={sentenceToShown(SLOTS_DEFAULT)}
        onChange={(e) => ctx.set(path, sentenceToStored(e.target.value))}
      />
      <p className="text-xs text-muted-foreground">
        How the three picks join into one line. {'{1}'} = {label(0).toUpperCase()}, {'{2}'} = {label(1).toUpperCase()},{' '}
        {'{3}'} = {label(2).toUpperCase()}. One line, at most {SLOTS_SENTENCE_MAX} characters. Leave it blank for the
        app’s own: “{sentenceToShown(SLOTS_DEFAULT)}”
      </p>
      <p className="text-xs" data-testid="slots-example">
        <span className="text-muted-foreground">Example: </span>
        {slotsLine(value, [first(0), first(1), first(2)])}
      </p>
      <Issues ctx={sentenceCtx} path={path} extra={problem} />
    </div>
  );
}

function NodeView({ node, indexes, ctx }: { node: FormNode; indexes: number[]; ctx: Ctx }) {
  switch (node.kind) {
    case 'text':
      if (node.path === SLOTS_SENTENCE_PATH) return <SlotsSentenceNode node={node} ctx={ctx} />;
      return <TextNode node={node} indexes={indexes} ctx={ctx} />;
    case 'number':
      return <NumberNode node={node} indexes={indexes} ctx={ctx} />;
    case 'fixed':
      return <FixedNode node={node} indexes={indexes} ctx={ctx} />;
    case 'choice':
      return <ChoiceNode node={node} indexes={indexes} ctx={ctx} />;
    case 'list':
      return <ListNode node={node} indexes={indexes} ctx={ctx} />;
  }
}

/**
 * Light / Spicy, as the template allows: the choice writes `catalog.only`. A game with a Spicy look
 * (owner, 3 Dec) lives in the Spicy world on Play, where it is shown to adults with Spicy on either way:
 * there the choice is the look (`skin: 'light'` for the light one), and `only` stays.
 */
function SkinControl({
  t,
  pillar,
  readOnly,
  issues,
}: {
  t: TemplateLimits;
  pillar: string;
  readOnly: boolean;
  issues: GatedIssue[];
}) {
  const { control, setValue } = useFormContext<EditorValues>();
  const catalog = useWatch({ control, name: 'catalog' });
  const game = entryTemplateOf(t.template)?.group === 'game';
  // In the Spicy world on Play: listed there, or stored there (a game on Play only, owner 6 Dec).
  const inSpicyWorld =
    (pillar === 'play' && catalog.category === 'spicy') ||
    (catalog.alsoPillars ?? []).some((a) => a.pillar === 'play' && a.category === 'spicy');
  const spicy = isSpicy(catalog) && !(game && playsLight(catalog));
  const opts = { shouldDirty: true, shouldValidate: true } as const;
  const setSpicy = (on: boolean) => {
    if (game && inSpicyWorld) {
      setValue('catalog.only', onlyList([...catalog.only, 'spicy']), opts);
      setValue('catalog.skin', on ? null : 'light', opts);
      return;
    }
    // Only the Spicy value changes: Long distance or Kids set beside it stay (QC 24 panel A2).
    setValue(
      'catalog.only',
      on ? onlyList([...catalog.only, 'spicy']) : catalog.only.filter((o) => o !== 'spicy'),
      opts,
    );
  };
  // A game turns Spicy only from the Spicy world (it would show in a light world to Spicy users only).
  const gameOutside = game && !inSpicyWorld && !spicy;
  const own = issues.filter((i) => i.field === 'catalog.only');
  return (
    <div className="flex flex-col gap-1">
      <p className="text-sm font-medium">Skin</p>
      {hasSkinChoice(t) ? (
        <>
          <div className="flex gap-1" role="group" aria-label="Skin">
            {(['light', 'spicy'] as const).map((s) => (
              <Button
                key={s}
                type="button"
                size="sm"
                variant={(s === 'spicy') === spicy ? 'default' : 'outline'}
                aria-pressed={(s === 'spicy') === spicy}
                disabled={readOnly || (s === 'spicy' && gameOutside)}
                onClick={() => setSpicy(s === 'spicy')}
              >
                {s === 'light' ? 'Normal' : 'Spicy'}
              </Button>
            ))}
          </div>
          {game && inSpicyWorld && (
            <p className="text-sm text-muted-foreground">
              {spicy
                ? 'Spicy look, in the Spicy world (adults with Spicy on)'
                : 'Normal look, in the Spicy world (adults with Spicy on)'}
            </p>
          )}
          {gameOutside && (
            <p className="text-sm text-muted-foreground">
              To make it Spicy, put it in the Spicy world on Play first (Catalog tab).
            </p>
          )}
        </>
      ) : (
        <p className="text-sm text-muted-foreground">
          {t.spicy === 'only'
            ? 'Spicy only'
            : playsLight(catalog) && isSpicy(catalog)
              ? 'Normal look, in the Spicy world (adults with Spicy on)'
              : 'Normal only (no spicy version)'}
          {isSpicy(catalog) !== (t.spicy === 'only') && !playsLight(catalog) && !readOnly && (
            <Button type="button" variant="link" size="sm" onClick={() => setSpicy(t.spicy === 'only')}>
              {t.spicy === 'only' ? 'Make it Spicy' : 'Make it Normal'}
            </Button>
          )}
        </p>
      )}
      {own.map((i, k) => (
        <IssueLine key={k} issue={i} />
      ))}
    </div>
  );
}

/** Body keys the template doesn't edit, shown read-only: they are kept exactly as they are. */
function keptKeys(raw: Json, nodes: FormNode[]): Json {
  const used = new Set(nodes.map((n) => pathKeys(n.path.replace(/\[\]/g, ''))[1]).filter(Boolean) as string[]);
  const usedDeck = new Set(
    nodes
      .map((n) => pathKeys(n.path.replace(/\[\]/g, '')))
      .filter((k) => k[1] === 'deck')
      .map((k) => k[2])
      .filter(Boolean) as string[],
  );
  const out: Json = {};
  for (const [k, v] of Object.entries(raw)) {
    if (k === 'deck' && isObj(v)) {
      const rest = Object.fromEntries(Object.entries(v).filter(([dk]) => dk !== 'type' && !usedDeck.has(dk)));
      if (Object.keys(rest).length) out.deck = rest;
    } else if (!used.has(k)) out[k] = v;
  }
  return out;
}

/**
 * The Content tab in template mode: the template's fields in its shape, from GET
 * admin/content/limits, with the counts and rules and the problems under each field while you type.
 */
export function TemplateForm({
  spec,
  template: t,
  pillar,
  live,
  readOnly,
  entry = false,
}: {
  spec: ContentLimitsSpec;
  template: TemplateLimits;
  pillar: string;
  /** Live, the baseline approve measures against (null for a new item). */
  live: ContentSnapshot | null;
  readOnly: boolean;
  /** The new-item flow: skin and template were chosen earlier, so neither is repeated here. */
  entry?: boolean;
}) {
  const { control, setValue, getValues } = useFormContext<EditorValues>();
  const raw = useWatch({ control, name: 'raw' });
  const { errors } = useFormState({ control, name: 'raw' });
  const { issues } = useTemplateIssues(spec, t, pillar, live);
  const fields = React.useMemo(() => templateFields(spec, t, pillar), [spec, t, pillar]);
  const root = React.useMemo(() => ({ body: raw }), [raw]);
  const nodes = React.useMemo(() => templateForm(fields, root), [fields, root]);
  const typing = React.useMemo(
    () =>
      new Map(
        [...answerPairIssues(raw), ...slotsSentenceIssues(raw)].map((i) => [
          `body.${i.path
            .map((k) => (typeof k === 'number' ? `[${k}]` : k))
            .join('.')
            .replace(/\.\[/g, '[')}`,
          i.message,
        ]),
      ),
    [raw],
  );
  const ctx: Ctx = {
    root,
    typing,
    byPath: issuesByPath(issues),
    errors,
    readOnly,
    set: (path, value) => {
      const keys = pathKeys(path);
      if (keys[0] !== 'body') return;
      setValue('raw', setAt(getValues('raw'), keys.slice(1), value), { shouldDirty: true, shouldValidate: true });
    },
    choose: (path, value) => {
      const keys = pathKeys(path);
      if (keys[0] !== 'body') return;
      const next = dropWhenOff({ body: setAt(getValues('raw'), keys.slice(1), value) }, fields);
      setValue('raw', next.body, { shouldDirty: true, shouldValidate: true });
    },
  };
  const blocking = issues.filter((i) => i.blocksApprove).length;
  const advice = issues.filter((i) => i.severity === 'advice').length;
  const kept = keptKeys(raw, nodes);

  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-3 rounded-lg border p-3" aria-label="Template">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Template</p>
            <p className="font-medium">{t.name}</p>
            <p className="text-xs text-muted-foreground">
              {entry ? '' : `${t.type} · `}
              {t.modes.map((m) => MODE_LABEL[m]).join(', ')} · ends: {t.ending}
            </p>
          </div>
          {!entry && <SkinControl t={t} pillar={pillar} readOnly={readOnly} issues={issues} />}
        </div>
        <p className="text-sm" role="status">
          {blocking ? (
            <span className="text-destructive">
              {blocking} {blocking === 1 ? 'problem blocks' : 'problems block'} approval
            </span>
          ) : (
            <span className="text-success">Fits the template</span>
          )}
          {advice > 0 && (
            <span className="text-muted-foreground">
              {' '}
              · {advice} {advice === 1 ? 'piece' : 'pieces'} of advice
            </span>
          )}
        </p>
        {(t.fixed.length > 0 || t.notInModel.length > 0) && (
          <details className="text-xs text-muted-foreground">
            <summary className="cursor-pointer">What the app fixes, and what this template can’t hold yet</summary>
            {t.fixed.length > 0 && (
              <ul className="mt-1 list-disc pl-4">
                {t.fixed.map((f) => (
                  <li key={f}>Fixed by the app: {f}</li>
                ))}
              </ul>
            )}
            {t.notInModel.length > 0 && (
              <ul className="mt-1 list-disc pl-4">
                {t.notInModel.map((f) => (
                  <li key={f}>Not in the content model yet: {f}</li>
                ))}
              </ul>
            )}
          </details>
        )}
      </section>

      {nodes.length === 0 ? (
        <p className="flex items-center gap-2 rounded-lg border p-3 text-sm text-muted-foreground">
          <InfoIcon className="size-4" />
          {entry
            ? 'Nothing else to write: the app fixes this template’s copy.'
            : 'This template has no content to enter: the app fixes its copy. Fill in the Catalog tab.'}
        </p>
      ) : (
        <fieldset disabled={readOnly} className="flex min-w-0 flex-col gap-4">
          {nodes.map((n) => (
            <NodeView key={n.path} node={n} indexes={[]} ctx={ctx} />
          ))}
        </fieldset>
      )}

      {Object.keys(kept).length > 0 && (
        <details className="rounded-lg border p-3 text-sm">
          <summary className="cursor-pointer font-medium">Kept as is (not part of this template)</summary>
          <p className="mt-1 text-xs text-muted-foreground">
            The app may still read these. Saving keeps them exactly as they are.
          </p>
          <pre className="mt-2 max-h-64 overflow-auto rounded bg-muted p-2 text-xs">
            {JSON.stringify(kept, null, 2)}
          </pre>
        </details>
      )}
    </div>
  );
}
