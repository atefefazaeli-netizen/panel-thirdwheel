import { describe, expect, it } from 'vitest';
import specJson from '@/mocks/data/content-limits.json';
import { templateFields } from '../hooks/use-template-issues';
import {
  cookDuration,
  cookTiming,
  ENTRY_TEMPLATES,
  OUT_WORLDS,
  QUIZ_WORLDS,
  SPICY_WORLD,
  emptyPlacement,
  forcedWho,
  onlyFor,
  whoBesideForced,
  pasteLines,
  placementCatalog,
  placementLines,
  placementProblems,
  storedHome,
  templatesFor,
  variantFor,
  variantsFor,
  type PlacementChoice,
} from './entry';
import { SAMPLE_TEST_ITEMS } from '../samples/test-items';
import { createRecipe, starterBody, templateForm, templateOf, type ContentLimitsSpec, type FormNode } from './limits';

const spec = specJson as unknown as ContentLimitsSpec;
const byN = (n: number) => ENTRY_TEMPLATES.find((t) => t.n === n)!;
const names = (l: { name: string }[]) => l.map((t) => t.name);

describe('content entry flow: templates by skin and tab', () => {
  it('Light lists every guide template under its home tab and the tabs it also plays on', () => {
    expect(names(templatesFor('quiz', 'light'))).toEqual([
      'Pick one',
      'Fill the blank',
      'Hold the heart',
      'You or Me',
      'Never have I ever',
      'Open answer',
    ]);
    expect(names(templatesFor('play', 'light'))).toEqual([
      'You or Me',
      'Card deck',
      'Scratch',
      'Spin wheel',
      'Slots',
      'Timer challenge',
      'Draw & guess',
      'Rock paper scissors',
      'Shelf log',
    ]);
    expect(names(templatesFor('do', 'light'))).toEqual([
      'Card deck',
      'Scratch',
      'Spin wheel',
      'Slots',
      'Timer challenge',
      'Draw & guess',
      'Rock paper scissors',
      'Cook together',
      'Outdoor',
    ]);
  });

  it('Spicy has the five quizzes with a Spicy skin and, since 3 Dec, Card deck and Slots; You or Me becomes Spin the bottle', () => {
    expect(names(templatesFor('quiz', 'spicy'))).toEqual([
      'Pick one',
      'Hold the heart',
      'You or Me',
      'Never have I ever',
      'Open answer',
    ]);
    // Owner, 3 Dec: Pick a Card, Act It Out and Slots have a Spicy look (app f87def33). No other game does.
    expect(names(templatesFor('do', 'spicy'))).toEqual(['Card deck', 'Slots']);
    expect(names(templatesFor('play', 'spicy'))).toEqual(['You or Me', 'Card deck', 'Slots']);
    expect(variantFor(byN(4), 'light')?.template).toBe('swipe-to-choose');
    expect(variantFor(byN(4), 'spicy')?.template).toBe('spin-the-bottle');
    expect(variantFor(byN(2), 'spicy')).toBeNull();
  });

  it('the Spicy games show only once the server’s limits allow them (2026-12-03.1, not 2026-12-02.2)', () => {
    const before: ContentLimitsSpec = {
      ...spec,
      version: '2026-12-02.2',
      templates: spec.templates.map((t) =>
        ['pick-a-card', 'act-it-out', 'date-slots'].includes(t.template)
          ? { ...t, spicy: 'never' as const, skins: ['light' as const] }
          : t,
      ),
    };
    expect(names(templatesFor('play', 'spicy', before))).toEqual(['You or Me']);
    expect(names(templatesFor('do', 'spicy', before))).toEqual([]);
    expect(variantsFor(byN(7), 'spicy', before)).toEqual([]);
    expect(names(templatesFor('play', 'light', before))).toContain('Card deck');
    // The Spicy quizzes don't change.
    expect(names(templatesFor('quiz', 'spicy', before))).toEqual(names(templatesFor('quiz', 'spicy', spec)));
    expect(names(templatesFor('play', 'spicy', spec))).toEqual(['You or Me', 'Card deck', 'Slots']);
  });

  it('every template a person can create opens a content form whose lists can be added to, within its limits', () => {
    const checked: string[] = [];
    for (const et of ENTRY_TEMPLATES)
      for (const skin of ['light', 'spicy'] as const) {
        const v = variantFor(et, skin);
        if (!v) continue;
        const t = templateOf(spec, v.template);
        expect(t, `${v.template} is in the limits list`).not.toBeNull();
        const made = createRecipe(t!);
        expect('recipe' in made, `${v.template} can be created`).toBe(true);
        if (!('recipe' in made)) continue;
        const body = starterBody(t!, made.recipe);
        const nodes = templateForm(templateFields(spec, t!, made.recipe.pillar), { body });
        const lists = nodes.filter((n): n is Extract<FormNode, { kind: 'list' }> => n.kind === 'list');
        // Pick a Card's Act It Out words belong to the existing Act It Out item: not added here.
        for (const l of lists.filter((x) => x.path !== 'body.deck.decks'))
          expect(l.fixedLength, `${v.template}: ${l.path} can be added to`).toBe(false);
        // Lists inside an entry with a count of their own (Pick one's options) can be added to too.
        for (const l of lists)
          if (l.item !== 'text')
            for (const child of l.item)
              if (child.kind === 'list' && child.rules.some((r) => r.rule === 'count'))
                expect(child.fixedLength, `${v.template}: ${child.path}`).toBe(false);
        checked.push(`${v.template}${skin === 'spicy' ? ' (spicy)' : ''}`);
      }
    expect(checked).toHaveLength(22);
    // Templates with nothing to write still open (their copy is fixed by the app).
    expect(checked).toEqual(expect.arrayContaining(['rock-paper-scissors', 'outdoor', 'cook-together', 'date-slots']));
  });

  it('Shelf is never created from here; Partner picks and Act It Out are ways to play (owner, 2 Dec)', () => {
    expect(variantFor(byN(14), 'light')).toBeNull();
    expect(variantsFor(byN(6), 'light').map((v) => [v.template, v.variant])).toEqual([
      ['open-answer', 'Side by side'],
      ['partner-picks', 'Partner picks'],
    ]);
    expect(variantsFor(byN(6), 'spicy').map((v) => v.template)).toEqual(['open-answer', 'partner-picks']);
    expect(variantsFor(byN(7), 'light').map((v) => v.template)).toEqual(['pick-a-card', 'act-it-out']);
    expect(variantsFor(byN(7), 'spicy').map((v) => [v.template, v.variant])).toEqual([
      ['pick-a-card', 'Pick a Card'],
      ['act-it-out', 'Act It Out'],
    ]);
    expect(variantsFor(byN(10), 'spicy').map((v) => v.template)).toEqual(['date-slots']);
    expect(variantsFor(byN(8), 'spicy')).toEqual([]);
  });
});

describe('content entry flow: where it shows', () => {
  const p = (x: Partial<PlacementChoice>): PlacementChoice => ({ ...emptyPlacement(), ...x });

  it('several categories on the home tab: the first is the main one, the rest are extra (worlds too)', () => {
    const c = placementCatalog(byN(1), 'light', p({ cats: ['Would You Rather', 'Hot Takes', 'The Basics'] }));
    expect(c).toEqual({
      category: 'laughs',
      alsoIn: ['know-me'],
      sub: 'Would You Rather',
      alsoSubs: ['Hot Takes', 'The Basics'],
      alsoPillars: [],
    });
    expect(placementLines(byN(1), 'light', p({ cats: ['The Basics'] }))).toEqual([
      'Quiz › Know Me › A little about me',
    ]);
  });

  it('Do games and Cook together sit where the template puts them; nothing to choose', () => {
    expect(placementCatalog(byN(8), 'light', p({}))).toMatchObject({ category: 'nights-in', sub: 'From your quizzes' });
    expect(placementCatalog(byN(15), 'light', p({}))).toMatchObject({ category: 'nights-in', sub: 'Cook together' });
    expect(placementProblems(byN(8), 'light', p({}))).toEqual([]);
  });

  it('Card deck, Draw & guess, Rock paper scissors: saved on Do, listed on Play (the guide’s home) once a world is picked', () => {
    for (const n of [7, 12, 13]) {
      expect(storedHome(byN(n))).toBe('do');
      const off = p({ extra: { play: { world: '' } } });
      expect(placementProblems(byN(n), 'light', off)).toEqual([
        'Where it shows: pick a world on Play, or switch Play off.',
      ]);
      expect(placementCatalog(byN(n), 'light', p({ extra: { play: { world: 'laughs' } } })).alsoPillars).toEqual([
        { pillar: 'play', category: 'laughs' },
      ]);
    }
  });

  it('a quiz needs a world or category; an extra Do tab is always Nights in › From our quiz answers', () => {
    expect(placementProblems(byN(1), 'light', p({}))).toEqual([
      'Where it shows: tick at least one world or category on Quiz.',
    ]);
    // Owner, 7 Dec: the world alone, no older sub row (as the v2 import does).
    expect(placementProblems(byN(1), 'light', p({ worlds: ['laughs'] }))).toEqual([]);
    expect(placementCatalog(byN(1), 'light', p({ worlds: ['laughs'] }))).toMatchObject({ category: 'laughs' });
    expect(placementCatalog(byN(1), 'light', p({ worlds: ['laughs'] }))).not.toHaveProperty('sub');
    expect(placementCatalog(byN(8), 'light', p({ extra: { play: { world: 'us' } } })).alsoPillars).toEqual([
      { pillar: 'play', category: 'us' },
    ]);
    expect(placementCatalog(byN(12), 'light', p({ extra: { play: { world: 'laughs' } } })).alsoPillars).toEqual([
      { pillar: 'play', category: 'laughs' },
    ]);
  });

  it('Spicy items live in the Spicy world, on every tab', () => {
    const c = placementCatalog(byN(4), 'spicy', p({ cats: ['Strangers Again'], extra: { play: { world: 'spicy' } } }));
    expect(c).toMatchObject({
      category: 'spicy',
      sub: 'Strangers Again',
      alsoPillars: [{ pillar: 'play', category: 'spicy' }],
    });
  });
});

describe('content entry flow: who sees it', () => {
  it('Spicy, Someday Talks, Thoughtful surprises and Family days decide it; otherwise the person picks', () => {
    const e = emptyPlacement();
    expect(forcedWho('spicy', e, byN(3))?.only).toBe('spicy');
    expect(forcedWho('light', { ...e, cats: ['Someday Talks'] }, byN(1))?.only).toBe('opt-in');
    expect(forcedWho('light', { ...e, worlds: ['send'] }, byN(16))?.only).toBe('ld');
    expect(forcedWho('light', { ...e, worlds: ['family'] }, byN(16))?.only).toBe('kids');
    expect(onlyFor('light', e, byN(1), 'everyone')).toEqual([]);
    expect(onlyFor('light', e, byN(1), 'kids')).toEqual(['kids']);
  });

  it('QC 24 panel A2: a Spicy item can also be for long-distance couples (both must apply)', () => {
    const e = emptyPlacement();
    expect(whoBesideForced('spicy', e, byN(3))).toBe(true);
    expect(onlyFor('spicy', e, byN(3), 'ld')).toEqual(['spicy', 'ld']);
    expect(onlyFor('spicy', e, byN(3), 'everyone')).toEqual(['spicy']);
    // A world that decides it alone keeps its one value.
    expect(whoBesideForced('light', { ...e, worlds: ['send'] }, byN(16))).toBe(false);
    expect(onlyFor('light', { ...e, worlds: ['send'] }, byN(16), 'kids')).toEqual(['ld']);
    expect(onlyFor('light', e, byN(1), ['kids', 'ld'])).toEqual(['kids', 'ld']);
  });
});

describe('content entry flow: paste several', () => {
  it('one entry per line, fields split by |', () => {
    expect(pasteLines('A | 1 | 2 | 3\n\n  B|x \n')).toEqual([
      ['A', '1', '2', '3'],
      ['B', 'x'],
    ]);
  });
});

describe('sample test items use the app’s stored category keys', () => {
  it('every sample’s category is one its world lists (not the display label)', () => {
    const keys: Record<string, string[]> = { 'nights-in': ['From your quizzes', 'Cook together'] };
    for (const w of [...QUIZ_WORLDS, SPICY_WORLD, ...OUT_WORLDS]) keys[w.id] = w.cats.map((c) => c.key);
    for (const i of SAMPLE_TEST_ITEMS) {
      const sub = (i.catalog as { sub?: string }).sub;
      const world = (i.catalog as { category?: string }).category!;
      if (sub) expect(keys[world], `${i.id}: ${world} › ${sub}`).toContain(sub);
    }
  });
});

describe('cook together time', () => {
  it('labels a recipe like the server’s dishes', () => {
    expect(cookDuration(40)).toBe('40 min');
    expect(cookDuration(60)).toBe('1 hr');
    expect(cookDuration(75)).toBe('1 hr 15 min');
    expect(cookTiming(120)).toEqual({ minutes: 120, duration: '2 hr', meta: '2 hr · At home' });
  });
});
