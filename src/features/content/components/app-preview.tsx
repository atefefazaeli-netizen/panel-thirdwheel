import * as React from 'react';
import { useFormContext, useWatch } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { type EntryTemplate, type Skin } from '../lib/entry';
import { useContentPhoto } from '../hooks/use-content-photo';
import { MODE_LABEL, type TemplateLimits } from '../lib/limits';
import type { EditorValues } from '../schemas/editor';
import { slotsLine } from '../lib/slots';

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const deck = (raw: Json): Json => (isObj(raw.deck) ? raw.deck : {});
const text = (v: unknown, keys: string[] = ['text', 'q', 'prompt', 'body', 'answer', 'label']): string => {
  if (typeof v === 'string') return v;
  if (isObj(v)) for (const k of keys) if (typeof v[k] === 'string' && v[k]) return v[k] as string;
  return '';
};
const NAMES = ['Sara', 'Alex'] as const;

type View = 'card' | 'detail' | 'first';

/** The first list of the template's content and how many entries it has (for "1 of 8"). */
function mainList(template: string, raw: Json): unknown[] {
  switch (template) {
    case 'hold-the-heart':
    case 'pick-a-card':
      return arr(deck(raw).cards);
    case 'never-have-i-ever':
      return arr(deck(raw).statements);
    case 'open-answer':
      return arr(deck(raw).questions);
    case 'scratch-and-do':
      return arr(deck(raw).dares);
    case 'spin-and-play':
      return arr(deck(raw).slices);
    case 'date-slots':
      return arr(deck(raw).reels);
    case 'beat-the-clock':
      return arr(deck(raw).challenges);
    case 'draw-it':
      return arr(deck(raw).words);
    case 'cook-together':
      return arr(raw.steps);
    default:
      return arr(raw.cards);
  }
}

function Opt({ k, children }: { k?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex gap-2 rounded-xl border border-[var(--pl)] px-3 py-2 text-[13px] font-semibold">
      {k !== undefined && <span className="opacity-55">{k}</span>}
      <span className="min-w-0 break-words">{children}</span>
    </div>
  );
}
const Pill = ({ children }: { children: React.ReactNode }) => (
  <span className="inline-flex rounded-full bg-[var(--ps)] px-2.5 py-0.5 text-[11px] font-bold">{children}</span>
);
const Cta = ({ children }: { children: React.ReactNode }) => (
  <div className="rounded-xl bg-[#C42A3A] py-2.5 text-center text-[13px] font-bold text-white">{children}</div>
);
const Dim = ({ children }: { children: React.ReactNode }) => <p className="text-[11.5px] opacity-60">{children}</p>;
const Big = ({ children }: { children: React.ReactNode }) => (
  <p className="text-[18px] leading-snug font-extrabold break-words">{children}</p>
);

function FirstScreen({ template, raw, spicy, title }: { template: string; raw: Json; spicy: boolean; title: string }) {
  const list = mainList(template, raw);
  const first = list[0];
  const top = (count: boolean) => (
    <div className="flex justify-between text-[11px] font-bold opacity-60">
      <span>✕</span>
      <span>{count && list.length ? `1 of ${list.length}` : ''}</span>
      <span>{spicy ? 'Pass' : 'Skip'}</span>
    </div>
  );
  const empty = (what: string) => <Dim>Your first {what} shows here.</Dim>;
  switch (template) {
    case 'pick-one': {
      const opts = isObj(first) ? arr(first.pick).map((o) => text(o)) : [];
      return (
        <>
          {top(true)}
          <Dim>Choose one answer</Dim>
          {first ? <Big>{text(first) || 'Question'}</Big> : empty('question')}
          {opts.map((o, i) => (
            <Opt key={i} k={i + 1}>
              {o || `Option ${i + 1}`}
            </Opt>
          ))}
          <Opt k="+">Something else</Opt>
        </>
      );
    }
    case 'fill-the-blank': {
      const s = text(first);
      const [a, b] = s.includes('___') ? s.split('___') : [s, ''];
      return (
        <>
          {top(true)}
          {first ? (
            <Big>
              {a}
              <Pill>usually</Pill>
              {b}
            </Big>
          ) : (
            empty('sentence')
          )}
          <div className="flex flex-wrap gap-1">
            {['Always', 'Usually', 'Sometimes', 'Rarely', 'Never'].map((w) => (
              <Pill key={w}>{w}</Pill>
            ))}
          </div>
        </>
      );
    }
    case 'hold-the-heart':
      return (
        <>
          {top(true)}
          {first ? <Big>{text(first)}</Big> : empty('statement')}
          <p className="text-center text-[52px] leading-none text-[#C42A3A]">♥</p>
          <Dim>Hold the heart · No · Not really · Maybe · Yes · Absolutely</Dim>
        </>
      );
    case 'swipe-to-choose':
    case 'spin-the-bottle':
      return (
        <>
          {top(true)}
          <Dim>{template === 'spin-the-bottle' ? 'Spin the bottle' : 'Swipe to choose'}</Dim>
          {first ? <Big>Who’s more likely to {text(first)}</Big> : empty('statement')}
          <div className="grid grid-cols-2 gap-1.5">
            {[NAMES[0], 'Both', 'Neither', NAMES[1]].map((w) => (
              <Opt key={w}>{w}</Opt>
            ))}
          </div>
        </>
      );
    case 'never-have-i-ever':
      return (
        <>
          {top(true)}
          <div className="rounded-2xl bg-[var(--ps)] p-3">
            <Dim>Never have I ever…</Dim>
            {first ? <Big>{text(first)}</Big> : empty('statement')}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <Opt>← {(isObj(first) && typeof first.left === 'string' && first.left.trim()) || 'Never'}</Opt>
            <Opt>{(isObj(first) && typeof first.right === 'string' && first.right.trim()) || 'I have'} →</Opt>
          </div>
          {spicy && <Dim>Hold the card to peek first.</Dim>}
        </>
      );
    case 'open-answer':
      return (
        <>
          {top(true)}
          {first ? <Big>{text(first)}</Big> : empty('question')}
          <div className="min-h-20 rounded-xl border border-[var(--pl)] p-3 text-[12px] opacity-60">
            Type, or tap the mic to talk…
          </div>
        </>
      );
    case 'pick-a-card':
      return (
        <>
          <Big>Pick a card</Big>
          <div className="flex justify-center gap-1.5">
            <Opt>▢</Opt>
            <Opt>?</Opt>
            <Opt>▢</Opt>
          </div>
          {first ? (
            <div className="rounded-2xl bg-[var(--ps)] p-3">
              {isObj(first) && typeof first.tag === 'string' && first.tag && <Pill>{first.tag}</Pill>}
              <p className="mt-1 text-[14px] font-bold">{text(first)}</p>
            </div>
          ) : (
            empty('card')
          )}
        </>
      );
    case 'scratch-and-do':
      return (
        <>
          <Big>What’s under the foil?</Big>
          <div className="grid min-h-24 place-items-center rounded-2xl bg-[repeating-linear-gradient(45deg,#C9D1DE_0_8px,#DCE2EC_8px_16px)] text-[13px] font-bold text-[#1A2B4C]">
            Scratch here
          </div>
          {first ? <Dim>Then: {text(first)}</Dim> : empty('dare')}
        </>
      );
    case 'spin-and-play':
      return (
        <>
          <Big>Spin the wheel</Big>
          <div className="flex flex-wrap gap-1">
            {list.map((s, i) => (
              <Pill key={i}>{text(s, ['label']) || `Slice ${i + 1}`}</Pill>
            ))}
          </div>
          {first ? (
            <div className="rounded-2xl bg-[var(--ps)] p-3 text-[13px]">{text(first, ['prompt'])}</div>
          ) : (
            empty('slice')
          )}
        </>
      );
    case 'date-slots':
      return (
        <>
          <Big>Pull the lever</Big>
          <div className="grid grid-cols-3 gap-1.5">
            {[0, 1, 2].map((i) => {
              const r = list[i];
              const w = isObj(r) ? text(arr(r.words)[0]) : '';
              return <Opt key={i}>{w || (isObj(r) ? text(r, ['label']) : `Reel ${i + 1}`)}</Opt>;
            })}
          </div>
          <Dim>
            {slotsLine(
              typeof deck(raw).template === 'string' ? (deck(raw).template as string) : '',
              [0, 1, 2].map((i) => {
                const r = list[i];
                return (isObj(r) && text(arr(r.words)[0])) || (isObj(r) && text(r, ['label'])) || `reel ${i + 1}`;
              }) as [string, string, string],
            )}
          </Dim>
        </>
      );
    case 'beat-the-clock':
      return (
        <>
          {first ? <Big>{text(first)}</Big> : empty('challenge')}
          <p className="text-center text-[40px] font-extrabold">0:60</p>
          <Cta>Tap per answer</Cta>
        </>
      );
    case 'draw-it':
      return (
        <>
          <Dim>Draw this for {NAMES[1]}</Dim>
          {first ? <Big>{text(first)}</Big> : empty('word')}
          <div className="grid min-h-32 place-items-center rounded-xl border border-[var(--pl)] text-[12px] opacity-50">
            Drawing area · 60 s
          </div>
        </>
      );
    case 'rock-paper-scissors':
      return (
        <>
          <Big>First to 3</Big>
          <p className="text-center text-[28px]">✊ ✋ ✌️</p>
          <Dim>The round winner writes the loser’s dare.</Dim>
        </>
      );
    case 'cook-together': {
      const ing = arr(raw.ingredients);
      return (
        <>
          <Big>Got everything?</Big>
          {ing.length
            ? ing.map((x, i) => <Opt key={i}>{text(x, ['name', 'text']) || 'Ingredient'}</Opt>)
            : empty('ingredient')}
          <Cta>Start cooking</Cta>
        </>
      );
    }
    case 'outdoor':
      return (
        <>
          <Big>{title || 'Title'}</Big>
          <div className="flex flex-wrap gap-1">
            <Pill>📍 Place</Pill>
            <Pill>Best time</Pill>
            <Pill>AED for two</Pill>
          </div>
          <Cta>Add to Plans</Cta>
        </>
      );
  }
  return empty('screen');
}

/**
 * Review in the app: the item as the app shows it, from the form as you type. A close copy built from
 * Figma (the app is a phone app, the panel a website): TestFlight stays the real check.
 */
export function AppPreview({
  template,
  et,
  skin,
  places,
}: {
  template: TemplateLimits;
  et: EntryTemplate;
  skin: Skin;
  places: string[];
}) {
  const { control } = useFormContext<EditorValues>();
  const catalog = useWatch({ control, name: 'catalog' });
  const raw = useWatch({ control, name: 'raw' }) as Json;
  const [view, setView] = React.useState<View>('detail');
  const photo = useContentPhoto(catalog.photo);
  const spicy = skin === 'spicy';
  const title = catalog.title || 'Title';
  const intro = typeof raw.intro === 'string' ? raw.intro : typeof raw.howItPlays === 'string' ? raw.howItPlays : '';
  const count = mainList(template.template, raw).length;
  const meta =
    et.group === 'quiz'
      ? `${count} ${count === 1 ? 'question' : 'questions'} · ${catalog.duration || 'Under 5 min'}`
      : catalog.meta;
  const screen = (
    <div className="mx-auto w-full max-w-[290px] rounded-[34px] bg-[#0B1220] p-3 shadow-lg">
      <div
        className={cn(
          'flex min-h-[460px] flex-col gap-3 rounded-[24px] px-4 py-5 text-[13px]',
          spicy
            ? 'bg-[#2B0C14] text-[#FBE9EE] [--pl:#5C2338] [--ps:#47182A]'
            : 'bg-white text-[#1A2B4C] [--pl:#DCE2EC] [--ps:#F1F4F9]',
        )}
      >
        {view === 'card' && (
          <>
            <div className="flex justify-between text-[11px] font-bold opacity-60">
              <span>Explore</span>
              <span>{places[0] ?? ''}</span>
            </div>
            <div className="overflow-hidden rounded-2xl border border-[var(--pl)]">
              {photo ? (
                <img src={photo} alt="The item’s image" className="h-28 w-full object-cover" />
              ) : (
                <div className="h-28 bg-gradient-to-br from-[var(--ps)] to-transparent" />
              )}
              <div className="flex flex-col gap-0.5 px-3 py-2.5">
                <p className="text-[14px] font-bold break-words">{title}</p>
                <Dim>{meta}</Dim>
              </div>
            </div>
          </>
        )}
        {view === 'detail' && (
          <>
            <div className="flex justify-between text-[11px] font-bold opacity-60">
              <span>‹ Back</span>
              <span>♡</span>
            </div>
            {photo && <img src={photo} alt="The item’s image" className="h-32 w-full rounded-2xl object-cover" />}
            <Pill>{spicy ? 'Spicy' : (places[0]?.split(' › ')[1] ?? et.name)}</Pill>
            <p className="text-[19px] leading-tight font-extrabold break-words">{title}</p>
            {intro ? <p className="break-words">{intro}</p> : <Dim>The description shows here once it’s written.</Dim>}
            <Dim>{meta}</Dim>
            <p className="font-bold">How are you doing this?</p>
            {template.modes.map((m, i) => (
              <Opt key={m}>
                {i === 0 ? '●' : '○'} {MODE_LABEL[m].replace('partner', NAMES[1])}
              </Opt>
            ))}
            <Cta>Start</Cta>
          </>
        )}
        {view === 'first' && <FirstScreen template={template.template} raw={raw} spicy={spicy} title={catalog.title} />}
      </div>
    </div>
  );
  return (
    <div className="flex flex-col gap-3" aria-label="App preview">
      <div role="tablist" aria-label="Screen" className="flex flex-wrap gap-1">
        {(
          [
            ['card', 'Explore card'],
            ['detail', 'Detail page'],
            ['first', 'First screen'],
          ] as const
        ).map(([k, l]) => (
          <Button
            key={k}
            type="button"
            size="sm"
            role="tab"
            aria-selected={view === k}
            variant={view === k ? 'default' : 'outline'}
            onClick={() => setView(k)}
          >
            {l}
          </Button>
        ))}
      </div>
      {screen}
      <p className="text-xs text-muted-foreground">
        A close copy of the app built from Figma. TestFlight is the real check.
      </p>
    </div>
  );
}
