import { describe, expect, it } from 'vitest';
import specJson from '@/mocks/data/content-limits.json';
import {
  isDroppedAdvice,
  isDroppedAdviceLine,
  withoutDroppedAdvice,
  boardOf,
  checkLimits,
  concrete,
  countHint,
  createRecipe,
  emptyEntry,
  gateLimits,
  pathKeys,
  setAt,
  starterBody,
  templateForm,
  templateOf,
  type ContentLimitsSpec,
  type FormNode,
  type TemplateLimits,
} from './limits';

const spec = specJson as unknown as ContentLimitsSpec;
const t = (key: string) => templateOf(spec, key)!;
const lines = (pillar: string, template: string | null, snapshot: unknown) =>
  checkLimits(spec, pillar, template, snapshot as never).issues.map((i) => `${i.field}: ${i.message} [${i.severity}]`);
const cards = (n: number, extra: Record<string, unknown> = {}) =>
  Array.from({ length: n }, (_, i) => ({ text: `Card ${i + 1}`, ...extra }));

describe('content limits engine (driven by GET admin/content/limits)', () => {
  it('checks like the backend: counts, options, blank, settings, fixed sets', () => {
    expect(
      lines('quiz', 'pick-one', {
        catalog: { title: 'X' },
        body: {
          intro: 'Pick one each',
          cards: [
            ...cards(4, { pick: ['a', 'b', 'c'] }),
            { text: 'Two', pick: ['a', 'b'] },
            { text: 'S', scale: { min: 1, max: 5 } },
          ],
        },
      }),
    ).toEqual([
      'body.cards: 8 to 15 questions, has 6. [advice]',
      'body.cards[4].pick: exactly 3 options, has 2. [error]',
    ]);
    expect(
      lines('quiz', 'fill-the-blank', {
        catalog: {},
        body: {
          intro: 'Finish it',
          cards: [...cards(4).map((c) => ({ text: `${c.text} ___ end` })), { text: 'No blank' }],
          deck: { type: 'fill-the-blank', words: ['Never', 'Always'] },
        },
      }),
    ).toEqual([
      'body.cards: 8 to 15 statements, has 5. [advice]',
      'body.cards[4].text: Statement: mark the blank with ___ once, has 0. [error]',
      'body.deck.words: Word set: fixed as Always · Usually · Sometimes · Rarely · Never. [error]',
    ]);
    expect(
      lines('do', 'beat-the-clock', {
        catalog: {},
        body: { deck: { type: 'beat-the-clock', rounds: 6, seconds: 45, challenges: ['One'] } },
      }),
    ).toEqual([
      'body.deck.challenges: at least 6 challenges (one per round: 6 rounds), has 1. [error]',
      'body.deck.seconds: Seconds: exactly 60. [error]',
    ]);
  });

  it('every quiz needs its description (strict), on a board or none; games never do', () => {
    expect(checkLimits(spec, 'quiz', null, { catalog: {}, body: {} })).toMatchObject({
      template: 'detail-page',
      issues: [{ field: 'body.intro', rule: 'required', strict: true }],
    });
    expect(checkLimits(spec, 'do', null, { catalog: {}, body: {} })).toEqual({ template: null, issues: [] });
    expect(
      lines('do', 'spin-and-play', {
        catalog: {},
        body: {
          deck: {
            type: 'spin-and-play',
            slices: [
              { label: 'a', prompt: 'b' },
              { label: 'c', prompt: 'd' },
              { label: 'e', prompt: 'f' },
            ],
          },
        },
      }),
    ).toEqual([]);
  });

  it('Cook together needs ingredients (or the older need list) and 2 steps, strict', () => {
    expect(
      lines('do', 'cook-together', {
        catalog: { sub: 'Cook together' },
        body: { steps: [{ title: 'Chop', body: '' }] },
      }),
    ).toEqual([
      'body.ingredients: at least 1 ingredients, has 0. [error]',
      'body.steps: at least 2 steps, has 1. [error]',
      'body.steps[0].body: Step text: required. [error]',
    ]);
    expect(
      lines('do', 'cook-together', { catalog: {}, body: { need: ['Eggs, 4'], steps: [{ body: 'a' }, { body: 'b' }] } }),
    ).toEqual([]);
  });

  it('spicy rules follow the template: never, only', () => {
    expect(lines('do', 'scratch-and-do', { catalog: { only: 'spicy' }, body: { deck: { dares: [] } } })[0]).toBe(
      'catalog.only: Scratch has no spicy version. [error]',
    );
    expect(lines('quiz', 'spin-the-bottle', { catalog: {}, body: { intro: 'x', cards: cards(5) } })[0]).toBe(
      'catalog.only: Quiz · You or Me · Spin the bottle is spicy only: set only to spicy. [error]',
    );
  });

  it('gates like approve: live’s own problem never blocks unless strict or worse', () => {
    const live = checkLimits(spec, 'quiz', 'pick-one', {
      catalog: {},
      body: { cards: cards(4, { pick: ['a', 'b', 'c'] }) },
    });
    const same = checkLimits(spec, 'quiz', 'pick-one', {
      catalog: {},
      body: { cards: cards(4, { pick: ['a', 'b', 'c'] }) },
    });
    const worse = checkLimits(spec, 'quiz', 'pick-one', {
      catalog: {},
      body: { cards: cards(3, { pick: ['a', 'b', 'c'] }) },
    });
    const gated = gateLimits(same, live);
    expect(gated.find((i) => i.field === 'body.intro')).toMatchObject({
      blocksApprove: true,
      live: false,
      strict: true,
    });
    expect(gated.find((i) => i.field === 'body.cards' && i.severity === 'error')).toMatchObject({
      blocksApprove: false,
      live: true,
    });
    expect(gateLimits(worse, live).find((i) => i.field === 'body.cards' && i.severity === 'error')).toMatchObject({
      blocksApprove: true,
    });
    expect(gateLimits(same, null).find((i) => i.field === 'body.cards' && i.severity === 'error')).toMatchObject({
      blocksApprove: true,
    });
  });

  it('finds the board like the backend boardOf', () => {
    expect(boardOf({ code: null, pillar: 'quiz', kind: 'quiz-turn' }, { catalog: { screen: 'Quiz 4' } })).toBe(
      'pick-one',
    );
    expect(boardOf({ code: 'G-1-07', pillar: 'play', kind: 'type-play' }, {})).toBe('act-it-out');
    expect(
      boardOf({ code: null, pillar: 'quiz', kind: 'type-quiz' }, { catalog: {}, body: { deck: { type: 'V-YNM' } } }),
    ).toBe('hold-the-heart');
    expect(
      boardOf(
        { code: 'Q-6-05', pillar: 'quiz', kind: 'type-quiz' },
        { catalog: {}, body: { deck: { type: 'V-YNM' } } },
      ),
    ).toBeNull();
    expect(boardOf({ code: null, pillar: 'do', kind: 'do-home' }, { catalog: { sub: 'Cook together' } })).toBe(
      'cook-together',
    );
    expect(
      boardOf({ code: null, pillar: 'quiz', kind: 'type-quiz' }, { catalog: {}, body: { deck: { type: 'V-SL' } } }),
    ).toBeNull();
  });
});

const shape = (nodes: FormNode[]): unknown[] =>
  nodes.map((n) =>
    n.kind === 'list'
      ? { list: n.path, item: n.item === 'text' ? 'text' : shape(n.item), fixedLength: n.fixedLength }
      : { [n.kind]: n.path },
  );

describe('the template form comes from the spec’s field paths', () => {
  it('Pick one: cards with a question and exactly 3 options', () => {
    expect(shape(templateForm(t('pick-one').fields, {}))).toEqual([
      {
        list: 'body.cards',
        item: [{ text: 'body.cards[].text' }, { list: 'body.cards[].pick', item: 'text', fixedLength: false }],
        fixedLength: false,
      },
    ]);
  });

  it('Slots: three reels, each a label and six words; Timer: challenges as text', () => {
    expect(shape(templateForm(t('date-slots').fields, {}))).toEqual([
      {
        list: 'body.deck.reels',
        item: [
          { text: 'body.deck.reels[].label' },
          { list: 'body.deck.reels[].words', item: 'text', fixedLength: false },
        ],
        fixedLength: false,
      },
      { number: 'body.deck.pulls' },
    ]);
    expect(shape(templateForm(t('beat-the-clock').fields, {}))).toEqual([
      { list: 'body.deck.challenges', item: 'text', fixedLength: false },
      { number: 'body.deck.seconds' },
    ]);
  });

  it('Card deck: an extra deck’s words can be edited, the decks list has no add or remove', () => {
    const decks = templateForm(t('pick-a-card').fields, {}).find((n) => n.path === 'body.deck.decks');
    expect(decks).toMatchObject({ kind: 'list', fixedLength: true });
  });

  it('follows an older format’s path when that is where the data is (G-1-03 rounds)', () => {
    const nodes = templateForm(t('swipe-to-choose').fields, { body: { deck: { rounds: [{ q: 'Who…' }] } } });
    expect(shape(nodes)[0]).toEqual({
      list: 'body.deck.rounds',
      item: [{ text: 'body.deck.rounds[].q' }],
      fixedLength: false,
    });
    expect(shape(templateForm(t('cook-together').fields, { body: { need: ['Eggs'] } }))[0]).toEqual({
      list: 'body.need',
      item: 'text',
      fixedLength: false,
    });
  });

  it('a template the panel never saw renders from its fields alone', () => {
    const made: TemplateLimits = {
      ...t('scratch-and-do'),
      template: 'future-board',
      name: 'Future board',
      fields: [
        { field: 'body.deck.tiles', label: 'tiles', rule: 'count', min: 4, max: 4, severity: 'error', figma: '' },
        { field: 'body.deck.tiles[].word', label: 'Word', rule: 'required', severity: 'error', figma: '' },
        { field: 'body.deck.timer', label: 'Timer', rule: 'setting', min: 30, max: 90, severity: 'error', figma: '' },
      ],
    };
    const nodes = templateForm(made.fields, {});
    expect(shape(nodes)).toEqual([
      { list: 'body.deck.tiles', item: [{ text: 'body.deck.tiles[].word' }], fixedLength: false },
      { number: 'body.deck.timer' },
    ]);
    expect(countHint((nodes[0] as Extract<FormNode, { kind: 'list' }>).rules)).toBe('exactly 4 to go live');
    expect(createRecipe(made)).toEqual({ reason: 'The panel doesn’t know how to start this template yet.' });
  });

  it('new entries and new items start in the template’s shape', () => {
    const cardsNode = templateForm(t('pick-one').fields, {})[0] as Extract<FormNode, { kind: 'list' }>;
    expect(emptyEntry(cardsNode)).toEqual({ text: '', pick: ['', '', ''] });
    const fill = t('fill-the-blank');
    const made = createRecipe(fill);
    expect('recipe' in made && starterBody(fill, made.recipe)).toEqual({
      deck: { type: 'fill-the-blank', words: ['Always', 'Usually', 'Sometimes', 'Rarely', 'Never'] },
      cards: [],
    });
    expect(createRecipe(t('act-it-out'))).toHaveProperty('reason');
    expect(createRecipe(t('partner-picks'))).toHaveProperty('reason');
  });

  it('paths: concrete indexes and immutable, order-keeping writes', () => {
    expect(concrete('body.cards[].pick', [3])).toBe('body.cards[3].pick');
    expect(pathKeys('body.deck.reels[2].words[0]')).toEqual(['body', 'deck', 'reels', 2, 'words', 0]);
    const body = { a: 1, deck: { type: 'x', z: true, words: ['a'] } };
    const next = setAt(body, ['deck', 'words', 1], 'b');
    expect(next).toEqual({ a: 1, deck: { type: 'x', z: true, words: ['a', 'b'] } });
    expect(Object.keys(next.deck)).toEqual(['type', 'z', 'words']);
    expect(body.deck.words).toEqual(['a']);
  });
});

describe('dropped advice (owner, 2 Dec)', () => {
  it('drops the 8 to 15 question advice and keeps the hard limits', () => {
    const spec = withoutDroppedAdvice(specJson as unknown as ContentLimitsSpec);
    const fields = spec.templates.flatMap((t) => t.fields);
    expect(fields.some((f) => f.severity === 'advice' && f.min === 8 && f.max === 15)).toBe(false);
    expect(fields.some((f) => f.severity === 'error' && f.rule === 'count' && f.min === 5 && f.max === 20)).toBe(true);
    expect(isDroppedAdviceLine('body.cards: 8 to 15 questions, has 6.')).toBe(true);
    expect(isDroppedAdviceLine('body.cards: 5 to 20 questions, has 3.')).toBe(false);
    // A 6-question quiz: the server's advice issue is dropped, a real limit is kept.
    expect(isDroppedAdvice({ severity: 'advice', rule: 'count', min: 8, max: 15 })).toBe(true);
    expect(isDroppedAdvice({ severity: 'error', rule: 'count', min: 5, max: 20 })).toBe(false);
  });
});
