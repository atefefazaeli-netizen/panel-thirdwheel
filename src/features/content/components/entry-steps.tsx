import { CheckIcon, LockIcon } from 'lucide-react';
import * as React from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import {
  AUDIENCE_LABEL,
  canWarmUp,
  extraTabs,
  extraWorlds,
  forcedWho,
  whoBesideForced,
  homeWorlds,
  lightInSpicy,
  lockedWhere,
  NIGHTS_IN_COOK,
  NIGHTS_IN_GAMES,
  OCCASION_WORDS,
  OUT_TIMES,
  picksGameTabs,
  SPICY_WORLD,
  spicyGame,
  storedHome,
  TAB_LABEL,
  TABS,
  templatesFor,
  TIME_WORDS,
  entryTemplateOf,
  variantFor,
  variantsFor,
  WHERE_WORDS,
  whereOptions,
  WHO_LABEL,
  type Audience,
  type EntryTemplate,
  type PlacementChoice,
  type Skin,
  type Tab,
  type WhereValue,
  type Who,
  type World,
} from '../lib/entry';
import { createRecipe, MODE_LABEL, templateOf, type ContentLimitsSpec } from '../lib/limits';
import {
  AUDIENCE_HELP,
  COUPLE_STAGES,
  STAGE_HELP,
  STAGE_LABEL,
  type CoupleStage,
  WARM_UP_HELP,
} from '../schemas/editor';

/** One numbered step of the entry flow. */
export function Step({
  n,
  title,
  hint,
  tag,
  children,
}: {
  n: number;
  title: string;
  hint?: React.ReactNode;
  tag?: string;
  children: React.ReactNode;
}) {
  const id = `entry-step-${n}`;
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="grid size-6 place-items-center rounded-md bg-primary text-xs font-semibold text-primary-foreground">
          {n}
        </span>
        <h2 id={id} className="text-base font-semibold">
          {title}
        </h2>
        {tag && (
          <Badge variant="outline" className="font-normal">
            {tag}
          </Badge>
        )}
      </div>
      {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
      {children}
    </section>
  );
}

/** A tag-like toggle. */
export function Chip({
  on,
  onClick,
  disabled,
  children,
  label,
}: {
  on: boolean;
  onClick?: () => void;
  disabled?: boolean;
  children: React.ReactNode;
  label?: string;
}) {
  return (
    <Button
      type="button"
      size="sm"
      variant={on ? 'default' : 'outline'}
      aria-pressed={on}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="h-8 rounded-full"
    >
      {on && <CheckIcon className="size-3.5" />}
      {children}
    </Button>
  );
}

/** A note that something is set for you. */
export function Fixed({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex flex-wrap items-center gap-2 rounded-md bg-muted/60 px-3 py-2 text-sm">
      <Badge variant="secondary" className="gap-1">
        <LockIcon className="size-3" />
        Set for you
      </Badge>
      <span>{children}</span>
    </p>
  );
}

/* ---------- 1 · Skin ---------- */

export function SkinStep({ skin, onChange }: { skin: Skin; onChange: (s: Skin) => void }) {
  return (
    <Step
      n={1}
      title="Skin"
      tag="One choice"
      hint={
        skin === 'spicy'
          ? 'Spicy lists the templates with a Spicy look. It places the item in the Spicy world, uses Pass instead of Skip, and keeps it away from Out, Family mode and notifications.'
          : 'Normal covers every template. A template with a Spicy look can switch to it after you pick it.'
      }
    >
      <div role="radiogroup" aria-label="Skin" className="flex gap-2">
        {(['light', 'spicy'] as const).map((s) => (
          <Button
            key={s}
            type="button"
            role="radio"
            aria-checked={skin === s}
            variant={skin === s ? 'default' : 'outline'}
            onClick={() => onChange(s)}
          >
            {s === 'light' ? 'Normal' : 'Spicy'}
          </Button>
        ))}
      </div>
    </Step>
  );
}

/* ---------- 2 · Template ---------- */

export function TemplateStep({
  spec,
  skin,
  tab,
  onTab,
  picked,
  onPick,
  onSkin,
}: {
  spec: ContentLimitsSpec;
  skin: Skin;
  tab: Tab;
  onTab: (t: Tab) => void;
  picked: string | null;
  onPick: (apiTemplate: string) => void;
  /** Owner, 3 Dec: Normal or Spicy, chosen on the template itself when it has both looks. */
  onSkin?: (s: Skin) => void;
}) {
  const list = templatesFor(tab, skin, spec);
  return (
    <Step
      n={2}
      title="Template"
      tag="One choice"
      hint="Templates from the content guide. Each is listed under every tab it can show on."
    >
      <div role="group" aria-label="Tab" className="flex gap-2">
        {TABS.map((k) => (
          <Button
            key={k}
            type="button"
            size="sm"
            variant={tab === k ? 'default' : 'outline'}
            aria-pressed={tab === k}
            onClick={() => onTab(k)}
          >
            {TAB_LABEL[k]}
          </Button>
        ))}
      </div>
      {list.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No {skin === 'spicy' ? 'Spicy ' : ''}templates on {TAB_LABEL[tab]}.
        </p>
      ) : (
        <div
          role="group"
          aria-label={`${TAB_LABEL[tab]} templates`}
          className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3"
        >
          {list.map((et) => {
            const v = variantFor(et, skin, spec);
            const t = v ? templateOf(spec, v.template) : null;
            const made = t ? createRecipe(t) : null;
            const ok = !!made && 'recipe' in made;
            const reason = !v
              ? et.note
              : made && 'reason' in made
                ? made.reason
                : !t
                  ? 'Not in the API’s templates yet.'
                  : null;
            const name =
              et.n === 4 && v ? `You or Me · ${skin === 'spicy' ? 'Spin the bottle' : 'Swipe to choose'}` : et.name;
            const on = !!v && variantsFor(et, skin, spec).some((x) => x.template === picked);
            return (
              <button
                key={et.n}
                type="button"
                aria-pressed={on}
                disabled={!ok}
                onClick={() => v && onPick(v.template)}
                className={cn(
                  'flex flex-col items-start gap-1 rounded-lg border p-3 text-left text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-60',
                  on ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted/60',
                )}
              >
                <span
                  className={cn('text-xs font-medium', on ? 'text-primary-foreground/80' : 'text-muted-foreground')}
                >
                  {et.n} · {et.home === tab ? 'home tab' : `home: ${TAB_LABEL[et.home]}`}
                </span>
                <span className="font-semibold">{name}</span>
                <span className={cn('text-xs', on ? 'text-primary-foreground/80' : 'text-muted-foreground')}>
                  {ok ? et.what : reason}
                </span>
              </button>
            );
          })}
        </div>
      )}
      {picked && onSkin && <LookPicker spec={spec} skin={skin} picked={picked} onSkin={onSkin} />}
      {picked && <VariantPicker spec={spec} skin={skin} picked={picked} onPick={onPick} />}
      {picked && <TemplateFacts spec={spec} template={picked} />}
    </Step>
  );
}

/**
 * Normal or Spicy on the picked template (owner, 3 Dec): Date Slots, Pick a Card and the rest that
 * have a Spicy look in the server's limits. Templates with one look show nothing here.
 */
function LookPicker({
  spec,
  skin,
  picked,
  onSkin,
}: {
  spec: ContentLimitsSpec;
  skin: Skin;
  picked: string;
  onSkin: (s: Skin) => void;
}) {
  const et = entryTemplateOf(picked);
  if (!et || !variantFor(et, 'light', spec) || !variantFor(et, 'spicy', spec)) return null;
  return (
    <div className="flex flex-col gap-1">
      <p className="text-sm font-medium" id="entry-look-label">
        Look
      </p>
      <div role="radiogroup" aria-labelledby="entry-look-label" className="flex flex-wrap gap-2">
        {(['light', 'spicy'] as const).map((s) => (
          <Button
            key={s}
            type="button"
            size="sm"
            role="radio"
            aria-checked={skin === s}
            variant={skin === s ? 'default' : 'outline'}
            onClick={() => skin !== s && onSkin(s)}
          >
            {s === 'light' ? 'Normal' : 'Spicy'}
          </Button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        {skin === 'spicy'
          ? 'Spicy look: shows in the Spicy world, to adults with Spicy on. Same fields as Normal.'
          : 'Normal look. Switch to Spicy for the Spicy world.'}
      </p>
    </div>
  );
}

/** A template with more than one way to play (Open answer, Card deck): pick the way. */
function VariantPicker({
  spec,
  skin,
  picked,
  onPick,
}: {
  spec: ContentLimitsSpec;
  skin: Skin;
  picked: string;
  onPick: (apiTemplate: string) => void;
}) {
  const et = entryTemplateOf(picked);
  const ways = et ? variantsFor(et, skin, spec).filter((v) => v.variant) : [];
  if (ways.length < 2) return null;
  return (
    <div className="flex flex-col gap-1">
      <p className="text-sm font-medium" id="entry-variant-label">
        Way to play
      </p>
      <div role="radiogroup" aria-labelledby="entry-variant-label" className="flex flex-wrap gap-2">
        {ways.map((v) => {
          const t = templateOf(spec, v.template);
          const ok = !!t && 'recipe' in createRecipe(t);
          return (
            <Button
              key={v.template}
              type="button"
              size="sm"
              role="radio"
              aria-checked={picked === v.template}
              variant={picked === v.template ? 'default' : 'outline'}
              disabled={!ok}
              onClick={() => onPick(v.template)}
            >
              {v.variant}
            </Button>
          );
        })}
      </div>
    </div>
  );
}

function TemplateFacts({ spec, template }: { spec: ContentLimitsSpec; template: string }) {
  const t = templateOf(spec, template);
  if (!t) return null;
  const live = t.modes.includes('bothPhones');
  return (
    <Fixed>
      Plays: {t.modes.map((m) => MODE_LABEL[m]).join(' · ')}. Live on both phones: <b>{live ? 'Yes' : 'No'}</b>.
    </Fixed>
  );
}

/* ---------- 3 · Where it shows ---------- */

function WorldBlock({
  world,
  value,
  onChange,
  single,
}: {
  world: World;
  value: PlacementChoice;
  onChange: (p: PlacementChoice) => void;
  single?: boolean;
}) {
  const toggleCat = (key: string) =>
    onChange({ ...value, cats: value.cats.includes(key) ? value.cats.filter((k) => k !== key) : [...value.cats, key] });
  if (!world.cats.length) {
    const on = value.worlds.includes(world.id);
    return (
      <Chip
        on={on}
        onClick={() =>
          onChange({
            ...value,
            worlds: on ? value.worlds.filter((w) => w !== world.id) : single ? [world.id] : [...value.worlds, world.id],
          })
        }
      >
        {world.label}
      </Chip>
    );
  }
  // Owner, 7 Dec: Explore categories are the rows now, so the world alone is enough (as the v2 import
  // does); the world's older sub rows stay optional.
  const inWorld = value.worlds.includes(world.id);
  const toggleWorld = () =>
    onChange({ ...value, worlds: inWorld ? value.worlds.filter((w) => w !== world.id) : [...value.worlds, world.id] });
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-xs font-semibold">{world.label}</p>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={`${world.label} categories`}>
        <Chip on={inWorld} onClick={toggleWorld}>
          {world.label}, world only
        </Chip>
        {world.cats.map((cat) => (
          <Chip key={cat.key} on={value.cats.includes(cat.key)} onClick={() => toggleCat(cat.key)}>
            {cat.label}
          </Chip>
        ))}
      </div>
    </div>
  );
}

function Accordion({
  title,
  count,
  open,
  onToggle,
  control,
  children,
}: {
  title: React.ReactNode;
  count?: string;
  open: boolean;
  onToggle: (open: boolean) => void;
  control?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <details
      open={open}
      onToggle={(e) => onToggle((e.currentTarget as HTMLDetailsElement).open)}
      className="rounded-lg border"
    >
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-3 px-3 py-2.5 text-sm font-semibold [&::-webkit-details-marker]:hidden">
        {title}
        {control}
        {count && <span className="ml-auto text-xs font-normal text-muted-foreground">{count}</span>}
      </summary>
      {children && <div className="flex flex-col gap-3 border-t px-3 py-3">{children}</div>}
    </details>
  );
}

export function PlacementStep({
  et,
  skin,
  value,
  onChange,
  where,
  onWhere,
  children,
}: {
  et: EntryTemplate;
  skin: Skin;
  value: PlacementChoice;
  onChange: (p: PlacementChoice) => void;
  where: WhereValue[];
  onWhere: (w: WhereValue[]) => void;
  /** Explore categories (owner, 7 Dec), under the tabs and worlds they follow. */
  children?: React.ReactNode;
}) {
  const home = storedHome(et);
  // The home tab and every tab that starts switched on (Card deck: Play) start open.
  const [open, setOpen] = React.useState<Partial<Record<Tab, boolean>>>(() => ({
    ...Object.fromEntries(TABS.filter((k) => !!value.extra[k]).map((k) => [k, true])),
    [home]: true,
  }));
  const worlds = homeWorlds(et, skin);
  const fixedDo =
    et.placement === 'cook'
      ? NIGHTS_IN_COOK
      : et.placement === 'nights-in-games' && home === 'do'
        ? NIGHTS_IN_GAMES
        : null;
  const homeCount = value.cats.length + value.worlds.length;
  const extras = extraTabs(et);
  // Games (owner, 6 Dec): Play and Do are switched on separately, at least one.
  const gameTabs = picksGameTabs(et);
  return (
    <Step
      n={3}
      title="Where it shows"
      tag="Tick all that fit"
      hint={
        gameTabs
          ? 'Switch on Play, Do or both (at least one). On Play, pick its world. The item appears once per page.'
          : 'Open a tab and tick its categories like tags. The item appears in each of them, once per page.'
      }
    >
      <div className="flex flex-col gap-2">
        {TABS.map((tab) => {
          if (gameTabs && tab === 'do' && home === 'do')
            return (
              <Accordion
                key={tab}
                title={<span>{TAB_LABEL[tab]}</span>}
                control={
                  <label className="flex items-center gap-2 font-normal" onClick={(ev) => ev.stopPropagation()}>
                    <Switch
                      checked={!value.noDo}
                      aria-label="Show on Do"
                      onCheckedChange={(v) => {
                        onChange({ ...value, noDo: !v });
                        setOpen({ ...open, [tab]: v });
                      }}
                    />
                    Show here
                  </label>
                }
                open={!value.noDo && !!open[tab]}
                onToggle={(o) => setOpen({ ...open, [tab]: o })}
              >
                {!value.noDo && fixedDo && (
                  <Fixed>
                    {fixedDo.worldLabel} › {fixedDo.cat.label}
                  </Fixed>
                )}
              </Accordion>
            );
          if (tab === home)
            return (
              <Accordion
                key={tab}
                title={
                  <>
                    <Badge>{TAB_LABEL[tab]}</Badge>
                    <span className="font-normal text-muted-foreground">home tab, set by the template</span>
                  </>
                }
                count={fixedDo ? undefined : homeCount ? `${homeCount} ticked` : 'nothing ticked yet'}
                open={!!open[tab]}
                onToggle={(o) => setOpen({ ...open, [tab]: o })}
              >
                {fixedDo ? (
                  <Fixed>
                    {fixedDo.worldLabel} › {fixedDo.cat.label}
                  </Fixed>
                ) : (
                  <>
                    {skin === 'spicy' && <Fixed>The Spicy world, from the skin.</Fixed>}
                    {worlds.every((w) => !w.cats.length) ? (
                      <div className="flex flex-wrap gap-1.5" role="group" aria-label={`${TAB_LABEL[tab]} worlds`}>
                        {worlds.map((w) => (
                          <WorldBlock key={w.id} world={w} value={value} onChange={onChange} />
                        ))}
                      </div>
                    ) : (
                      worlds.map((w) => <WorldBlock key={w.id} world={w} value={value} onChange={onChange} />)
                    )}
                  </>
                )}
                {canWarmUp(et) && (
                  <label className="flex items-start gap-3 rounded-md border p-3 text-sm">
                    <Switch
                      checked={!!value.warmUp}
                      aria-label="Also in Warm-up"
                      onCheckedChange={(v) => onChange({ ...value, warmUp: v })}
                    />
                    <span>
                      <span className="font-medium">Also in Warm-up</span>
                      <span className="block text-muted-foreground">{WARM_UP_HELP}</span>
                    </span>
                  </label>
                )}
              </Accordion>
            );
          const allowed = extras.includes(tab);
          const e = value.extra[tab];
          const on = !!e;
          return (
            <Accordion
              key={tab}
              title={<span className={allowed ? '' : 'text-muted-foreground'}>{TAB_LABEL[tab]}</span>}
              control={
                allowed ? (
                  <label className="flex items-center gap-2 font-normal" onClick={(ev) => ev.stopPropagation()}>
                    <Switch
                      checked={on}
                      aria-label={`${gameTabs ? 'Show' : 'Also show'} on ${TAB_LABEL[tab]}`}
                      onCheckedChange={(v) => {
                        // A Spicy game sits in the Spicy world on Play, its only world there.
                        const start = spicyGame(et, skin) && tab === 'play' ? { world: SPICY_WORLD.id } : { world: '' };
                        onChange({ ...value, extra: { ...value.extra, [tab]: v ? start : null } });
                        setOpen({ ...open, [tab]: v });
                      }}
                    />
                    {gameTabs ? 'Show here' : 'Also show here'}
                  </label>
                ) : (
                  <span className="text-xs font-normal text-muted-foreground">This template can’t play here</span>
                )
              }
              count={on && tab !== 'do' ? (e?.world ? '1 world' : 'pick a world') : undefined}
              open={allowed && on && !!open[tab]}
              onToggle={(o) => setOpen({ ...open, [tab]: o })}
            >
              {allowed && on && (
                <ExtraTab
                  et={et}
                  tab={tab}
                  skin={skin}
                  value={e!}
                  onChange={(x) => onChange({ ...value, extra: { ...value.extra, [tab]: x } })}
                />
              )}
            </Accordion>
          );
        })}
      </div>
      <div className="flex flex-col gap-1.5">
        <p className="text-sm font-semibold">Where pill</p>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Where">
          {whereOptions(et).map((w) => {
            const lock = lockedWhere(et).includes(w);
            const on = lock || where.includes(w);
            return (
              <Chip
                key={w}
                on={on}
                disabled={lock}
                onClick={() => onWhere(on ? where.filter((x) => x !== w) : [...where, w])}
              >
                {WHERE_WORDS[w]}
                {lock ? ' · always' : ''}
              </Chip>
            );
          })}
        </div>
        <p className="text-xs text-muted-foreground">Only the places this template can be played are offered.</p>
      </div>
      {children && (
        <div className="flex flex-col gap-1.5">
          <p className="text-sm font-semibold">Explore categories</p>
          <p className="text-xs text-muted-foreground">
            On every tab the item is on, the categories of its world and of All worlds it belongs in. The first on a tab
            is its main one there.
          </p>
          {children}
        </div>
      )}
    </Step>
  );
}

function ExtraTab({
  et,
  tab,
  skin,
  value,
  onChange,
}: {
  et: EntryTemplate;
  tab: Tab;
  skin: Skin;
  value: { world: string; cat?: string };
  onChange: (v: { world: string; cat?: string }) => void;
}) {
  if (tab === 'do')
    return (
      <Fixed>
        {NIGHTS_IN_GAMES.worldLabel} › {NIGHTS_IN_GAMES.cat.label}
      </Fixed>
    );
  const worlds = extraWorlds(tab, skin, et);
  const world = worlds.find((w) => w.id === value.world);
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs text-muted-foreground">
        {picksGameTabs(et) ? 'Pick one world' : 'An extra tab holds one world'}
        {tab === 'quiz' ? ' and one category' : ''}.
        {lightInSpicy(et, skin) && tab === 'play'
          ? ' Spicy: the light game shows in the Spicy world, to adults with Spicy on.'
          : ''}
      </p>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={`${TAB_LABEL[tab]} world`}>
        {worlds.map((w) => (
          <Chip
            key={w.id}
            on={value.world === w.id}
            onClick={() => onChange({ world: value.world === w.id ? '' : w.id })}
          >
            {w.label}
          </Chip>
        ))}
      </div>
      {world && world.cats.length > 0 && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={`${world.label} category`}>
          {world.cats.map((c) => (
            <Chip
              key={c.key}
              on={value.cat === c.key}
              onClick={() => onChange({ ...value, cat: value.cat === c.key ? undefined : c.key })}
            >
              {c.label}
            </Chip>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------- 4 · Who sees it ---------- */

export function WhoStep({
  et,
  skin,
  placement,
  who,
  onWho,
  audience,
  onAudience,
  stages,
  onStages,
}: {
  et: EntryTemplate;
  skin: Skin;
  placement: PlacementChoice;
  who: Who;
  onWho: (w: Who) => void;
  audience: Audience;
  onAudience: (a: Audience) => void;
  stages: CoupleStage[];
  onStages: (s: CoupleStage[]) => void;
}) {
  const forced = forcedWho(skin, placement, et);
  return (
    <Step n={4} title="Who sees it">
      {forced && <Fixed>{forced.why}</Fixed>}
      {(!forced || whoBesideForced(skin, placement, et)) && (
        <div role="radiogroup" aria-label="Who sees it" className="flex flex-wrap gap-2">
          {(Object.keys(WHO_LABEL) as Who[]).map((w) => (
            <Button
              key={w}
              type="button"
              role="radio"
              aria-checked={who === w}
              variant={who === w ? 'default' : 'outline'}
              onClick={() => onWho(w)}
            >
              {WHO_LABEL[w]}
            </Button>
          ))}
        </div>
      )}
      <div className="flex flex-col gap-1.5">
        <p className="text-sm font-semibold">Audience</p>
        <div role="radiogroup" aria-label="Audience" className="flex flex-wrap gap-2">
          {(Object.keys(AUDIENCE_LABEL) as Audience[]).map((a) => (
            <Button
              key={a}
              type="button"
              role="radio"
              aria-checked={audience === a}
              variant={audience === a ? 'default' : 'outline'}
              onClick={() => onAudience(a)}
            >
              {AUDIENCE_LABEL[a]}
            </Button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">{AUDIENCE_HELP}</p>
      </div>
      <StageTicks value={stages} onChange={onStages} />
    </Step>
  );
}

/** "Who sees it: stage" (owner, 6 Dec): three tick boxes, any combination; all three or none = all couples. */
export function StageTicks({
  value,
  onChange,
  disabled,
}: {
  value: readonly string[];
  onChange: (s: CoupleStage[]) => void;
  disabled?: boolean;
}) {
  const all = value.length === 0 || COUPLE_STAGES.every((s) => value.includes(s));
  return (
    <fieldset className="flex flex-col gap-1.5" aria-label="Stage">
      <legend className="text-sm font-semibold">Stage</legend>
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        {COUPLE_STAGES.map((s) => (
          <label key={s} className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={value.includes(s)}
              disabled={disabled}
              aria-label={STAGE_LABEL[s]}
              onCheckedChange={(on) =>
                onChange(COUPLE_STAGES.filter((x) => (x === s ? on === true : value.includes(x))))
              }
            />
            {STAGE_LABEL[s]}
          </label>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        {all
          ? 'All couples. '
          : `Only couples together ${COUPLE_STAGES.filter((s) => value.includes(s))
              .map((s) => STAGE_LABEL[s])
              .join(' or ')}. `}
        {STAGE_HELP}
      </p>
    </fieldset>
  );
}

/** Outdoor: Time and Budget for two, the two filters Explore shows at Out (app filters.ts). */
export function OutdoorDetails({
  minutes,
  onMinutes,
  price,
  onPrice,
}: {
  minutes: number;
  onMinutes: (m: number) => void;
  price: number | null;
  onPrice: (p: number | null) => void;
}) {
  const [text, setText] = React.useState(price && price > 0 ? String(price) : '');
  return (
    <div className="flex flex-col gap-3 rounded-lg border p-3">
      <div className="flex flex-col gap-1.5">
        <p className="text-sm font-semibold">
          Time it takes<span className="text-destructive"> *</span>
        </p>
        <div role="radiogroup" aria-label="Time it takes" className="flex flex-wrap gap-1.5">
          {OUT_TIMES.map((t) => (
            <Chip key={t.key} on={minutes === t.minutes} onClick={() => onMinutes(t.minutes)}>
              {t.label}
            </Chip>
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <p className="text-sm font-semibold">
          Budget for two<span className="text-destructive"> *</span>
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Chip
            on={price === 0}
            onClick={() => {
              setText('');
              onPrice(price === 0 ? null : 0);
            }}
          >
            Free
          </Chip>
          <span className="text-sm text-muted-foreground">or</span>
          <label className="flex items-center gap-2 text-sm">
            <span className="sr-only">Amount for two</span>
            <input
              aria-label="Amount for two"
              inputMode="decimal"
              className="h-8 w-28 rounded-md border bg-background px-2 text-sm"
              value={text}
              onChange={(e) => {
                const v = e.target.value.replace(/[^0-9.]/g, '');
                setText(v);
                const n = Number(v);
                onPrice(v && Number.isFinite(n) && n > 0 ? n : null);
              }}
            />
            for two
          </label>
        </div>
        <p className="text-xs text-muted-foreground">
          The app’s Budget filter shows its bands in $ (Free, under 25, 25 to 75, 75 to 150, 150+): enter the amount in
          the same currency.
        </p>
      </div>
    </div>
  );
}

/* ---------- 5 · Ranking ---------- */

type One<K extends string> = K | null;

function OneOf<K extends string>({
  label,
  words,
  value,
  onChange,
}: {
  label: string;
  words: Record<K, string>;
  value: One<K>;
  onChange: (v: One<K>) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-sm font-semibold">{label}</p>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
        {(Object.keys(words) as K[]).map((k) => (
          <Chip key={k} on={value === k} onClick={() => onChange(value === k ? null : k)}>
            {words[k]}
          </Chip>
        ))}
      </div>
    </div>
  );
}

export function RankingStep({
  occasion,
  time,
  onChange,
  children,
}: {
  children?: React.ReactNode;
  occasion: One<keyof typeof OCCASION_WORDS>;
  time: One<keyof typeof TIME_WORDS>;
  onChange: (v: { occasion?: One<keyof typeof OCCASION_WORDS>; time?: One<keyof typeof TIME_WORDS> }) => void;
}) {
  return (
    <Step
      n={5}
      title="Ranking"
      tag="Optional"
      hint="Never shown to users. A tag only lifts the item for the couples it suits most; nothing is hidden. One value per tag for now."
    >
      <OneOf
        label="Occasion · rises in the 14 days before"
        words={OCCASION_WORDS}
        value={occasion}
        onChange={(v) => onChange({ occasion: v })}
      />
      <OneOf
        label="Time · rises at that time of day or week"
        words={TIME_WORDS}
        value={time}
        onChange={(v) => onChange({ time: v })}
      />
      {children}
    </Step>
  );
}
