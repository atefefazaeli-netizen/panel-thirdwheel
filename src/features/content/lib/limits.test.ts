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
  dropWhenOff,
  emptyEntry,
  gateLimits,
  pathKeys,
  setAt,
  starterBody,
  templateForm,
  templateOf,
  type ContentLimitsSpec,
  type FieldLimit,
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
    ).toEqual(['body.cards[4].pick: exactly 3 options, has 2. [error]']);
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
      'body.cards[4].text: Statement: mark the blank with ___ once, has 0. [error]',
      'body.deck.words: Word set: fixed as Always · Usually · Sometimes · Rarely · Never. [error]',
    ]);
    // Owner, 2 Dec: rounds follow the challenges; each has its own target, rule and seconds.
    expect(
      lines('do', 'beat-the-clock', {
        catalog: {},
        body: {
          deck: {
            type: 'beat-the-clock',
            seconds: 5,
            challenges: [
              { text: 'Name countries in Africa', rule: 'Take turns. No repeats.', target: 10 },
              { text: '', target: 0, seconds: 45 },
            ],
          },
        },
      }),
    ).toEqual([
      'body.deck.challenges[1].text: Challenge: required. [error]',
      'body.deck.challenges[1].target: Target: 1 to 99. [error]',
      'body.deck.seconds: Default seconds: 10 to 300. [error]',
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

  it('Slots: three reels, each a label and 4 to 8 words, and the result sentence; Timer: each challenge with its rule, target and seconds', () => {
    expect(shape(templateForm(t('date-slots').fields, {}))).toEqual([
      {
        list: 'body.deck.reels',
        item: [
          { text: 'body.deck.reels[].label' },
          { list: 'body.deck.reels[].words', item: 'text', fixedLength: false },
        ],
        fixedLength: false,
      },
      { text: 'body.deck.template' },
      { number: 'body.deck.pulls' },
    ]);
    expect(shape(templateForm(t('beat-the-clock').fields, {}))).toEqual([
      {
        list: 'body.deck.challenges',
        item: [
          { text: 'body.deck.challenges[].text' },
          { text: 'body.deck.challenges[].rule' },
          { number: 'body.deck.challenges[].target' },
          { number: 'body.deck.challenges[].seconds' },
        ],
        fixedLength: false,
      },
      { number: 'body.deck.seconds' },
    ]);
  });

  it('Card deck: an extra deck’s words can be edited, the decks list has no add or remove', () => {
    const decks = templateForm(t('pick-a-card').fields, {}).find((n) => n.path === 'body.deck.decks');
    expect(decks).toMatchObject({ kind: 'list', fixedLength: true });
  });

  it('follows an older format’s path when that is where the data is (G-1-03 rounds)', () => {
    const nodes = templateForm(t('swipe-to-choose').fields, { body: { deck: { rounds: [{ q: 'Who…' }] } } });
    expect(shape(nodes)[0]).toEqual({ text: 'body.deck.ask' });
    expect(shape(nodes)[1]).toEqual({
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
    expect(createRecipe(t('shelf'))).toHaveProperty('reason');
  });

  it('Pick a Card starts with 5 rounds of 3 empty cards; Timer and Act It Out with their default seconds', () => {
    const start = (k: string) => {
      const made = createRecipe(t(k));
      return 'recipe' in made ? starterBody(t(k), made.recipe) : null;
    };
    const card = { tag: '', text: '' };
    expect(start('pick-a-card')).toEqual({
      deck: {
        type: 'pick-a-card',
        rounds: Array.from({ length: 5 }, () => ({ cards: [card, card, card] })),
        perRound: 3,
      },
    });
    expect(start('beat-the-clock')).toEqual({ deck: { type: 'beat-the-clock', challenges: [], seconds: 60 } });
    expect(start('act-it-out')).toEqual({ deck: { type: 'act-it-out', prompts: [], seconds: 45 } });
    expect(start('swipe-to-choose')).toMatchObject({ deck: { ask: 'Who’s more likely to…' } });
    expect(start('partner-picks')).toEqual({ deck: { type: 'partner-picks', ending: 'favourite', prompts: [] } });
    const words = templateForm(t('draw-it').fields, {})[0] as Extract<FormNode, { kind: 'list' }>;
    expect(emptyEntry(words)).toEqual({ word: '', decoys: ['', '', ''] });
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

describe('Batch 1 template fields (owner, 2 Dec)', () => {
  const sp = withoutDroppedAdvice(specJson as unknown as ContentLimitsSpec);
  const check = (pillar: string, template: string, body: Record<string, unknown>, catalog = {}) =>
    checkLimits(sp, pillar, template, { catalog, body }).issues.map((i) => `${i.field}: ${i.message}`);
  const intro = 'Five of them';

  it('length: the own answers fit the swipe stamp; a top line is optional', () => {
    const st = (x: Record<string, unknown>) => ({ q: 'slept in an airport', ...x });
    expect(
      check('quiz', 'never-have-i-ever', {
        intro,
        deck: {
          type: 'V-NH',
          statements: [
            st({ left: 'Hand back', right: 'Keep it', overline: 'Honesty' }),
            st({ left: 'A very long left answer here', right: 'Ok' }),
            st({}),
            st({}),
            st({}),
          ],
        },
      }),
    ).toEqual(['body.deck.statements[1].left: Swipe left answer (empty: Never): at most 20 characters, has 28.']);
  });

  it('when: Partner picks’ question and ending apply to new decks only, older shapes keep their own', () => {
    const prompts = Array.from({ length: 5 }, (_, i) => ({ q: `Question ${i + 1}`, helper: '' }));
    expect(check('quiz', 'partner-picks', { intro, deck: { type: 'partner-picks', ending: 'rule', prompts } })).toEqual(
      [],
    );
    expect(
      check('quiz', 'partner-picks', { intro, deck: { type: 'partner-picks', ending: 'other', prompts } }),
    ).toEqual([
      'body.deck.ending: Ending: one of Pick a favourite · Pick the lie · Pick one rule (saved to Our deal breakers).',
    ]);
    // Two Truths & a Lie keeps its one prompt and no ending.
    expect(check('play', 'partner-picks', { deck: { type: 'V-2T', prompt: 'When I was little…' } })).toEqual([
      'body.deck.prompt: at least 5 prompts, has 1.',
    ]);
    const old = templateForm(t('partner-picks').fields, { body: { deck: { type: 'V-2T', prompt: 'x' } } });
    expect(old.map((n) => n.path)).toEqual(['body.deck.prompt']);
    const made = templateForm(t('partner-picks').fields, { body: { deck: { type: 'partner-picks' } } });
    expect(made.map((n) => [n.kind, n.path])).toEqual([
      ['list', 'body.deck.prompts'],
      ['choice', 'body.deck.ending'],
    ]);
  });

  it('maxFrom and minFrom: every round has exactly the cards-per-round number', () => {
    const card = { tag: 'Tag', text: 'Question?' };
    const rounds = (n: number, per: number) => Array.from({ length: n }, () => ({ cards: Array(per).fill(card) }));
    expect(check('do', 'pick-a-card', { deck: { type: 'pick-a-card', perRound: 3, rounds: rounds(5, 3) } })).toEqual(
      [],
    );
    expect(
      check('do', 'pick-a-card', {
        deck: { type: 'pick-a-card', perRound: 3, rounds: [...rounds(2, 3), { cards: [card, card] }] },
      }),
    ).toEqual(['body.deck.rounds[2].cards: exactly 3 cards, has 2.']);
    expect(check('do', 'pick-a-card', { deck: { type: 'pick-a-card', perRound: 2, rounds: rounds(2, 2) } })).toEqual([
      'body.deck.rounds: 3 to 8 rounds, has 2.',
    ]);
  });

  it('server rules: an absent setting reads as its default; an out-of-range per-round number is reported once', () => {
    const card = { tag: 'Tag', text: 'Question?' };
    const rounds = (n: number, per: number) => Array.from({ length: n }, () => ({ cards: Array(per).fill(card) }));
    expect(check('do', 'pick-a-card', { deck: { type: 'pick-a-card', rounds: rounds(3, 3) } })).toEqual([]);
    expect(check('do', 'pick-a-card', { deck: { type: 'pick-a-card', perRound: 5, rounds: rounds(3, 3) } })).toEqual([
      'body.deck.perRound: Cards per round: 2 to 4.',
    ]);
  });

  it('Draw & guess: each word with exactly 3 wrong answers; Slots: 4 to 8 words per reel', () => {
    const w = (word: string, decoys?: string[]) => ({ word, ...(decoys ? { decoys } : {}) });
    expect(
      check('do', 'draw-it', {
        deck: {
          type: 'draw-it',
          words: [w('A', ['b', 'c', 'd']), w('B'), w('C', ['x', '']), w('D'), w('E'), w('F')],
        },
      }),
    ).toEqual([
      'body.deck.words[2].decoys: exactly 3 wrong answers, has 2.',
      'body.deck.words[2].decoys[1]: Wrong answer: required.',
    ]);
    const reel = (label: string, n: number) => ({ label, words: Array.from({ length: n }, (_, i) => `${label} ${i}`) });
    expect(
      check('do', 'date-slots', {
        deck: { type: 'date-slots', reels: [reel('MOVE', 6), reel('WHERE', 5), reel('FOR', 5)] },
      }),
    ).toEqual([]);
    expect(
      check('do', 'date-slots', {
        deck: { type: 'date-slots', reels: [reel('MOVE', 3), reel('WHERE', 5), reel('FOR', 9)] },
      }),
    ).toEqual(['body.deck.reels[0].words: 4 to 8 words, has 3.', 'body.deck.reels[2].words: 4 to 8 words, has 9.']);
  });

  it('a light game can sit in the Spicy world when it says so (skin: light)', () => {
    const words = Array.from({ length: 6 }, (_, i) => ({ word: `W${i}`, decoys: ['a', 'b', 'c'] }));
    const body = { deck: { type: 'draw-it', words } };
    expect(check('do', 'draw-it', body, { category: 'spicy', only: 'spicy' })).toEqual([
      'catalog.only: Draw & guess (Draw It) has no spicy version.',
    ]);
    expect(check('do', 'draw-it', body, { category: 'spicy', only: 'spicy', skin: 'light' })).toEqual([]);
  });

  it('Pick a Card, Act It Out and Slots can be Spicy (owner, 3 Dec: the Spicy look, app f87def33)', () => {
    const rounds = Array.from({ length: 3 }, () => ({ cards: Array(3).fill({ tag: 'T', text: 'Q' }) }));
    const spicy = { only: 'spicy', alsoPillars: [{ pillar: 'play', category: 'spicy' }] };
    const card = { deck: { type: 'pick-a-card', perRound: 3, rounds } };
    expect(check('do', 'pick-a-card', card, spicy)).toEqual([]);
    expect(check('do', 'pick-a-card', card, { ...spicy, skin: 'light' })).toEqual([]);
    const act = {
      deck: { type: 'act-it-out', seconds: 45, prompts: 'abcdef'.split('').map((answer) => ({ answer })) },
    };
    expect(check('do', 'act-it-out', act, spicy)).toEqual([]);
    const reel = (label: string) => ({ label, words: ['a', 'b', 'c', 'd'].map((x) => `${label} ${x}`) });
    const slots = { deck: { type: 'date-slots', reels: [reel('MOVE'), reel('WHERE'), reel('FOR')] } };
    expect(check('do', 'date-slots', slots, spicy)).toEqual([]);
    // Everything else about them stays: the same fields and limits on both skins.
    for (const key of ['pick-a-card', 'act-it-out', 'date-slots'])
      expect([t(key).spicy, t(key).skins], key).toEqual(['allowed', ['light', 'spicy']]);
    for (const key of ['scratch-and-do', 'spin-and-play', 'beat-the-clock', 'draw-it', 'rock-paper-scissors'])
      expect(t(key).spicy, key).toBe('never');
  });

  it('dropWhenOff clears values whose field no longer applies', () => {
    const fields: FieldLimit[] = [
      {
        field: 'body.mode',
        label: 'Mode',
        rule: 'choice',
        values: ['a', 'b'],
        default: 'a',
        severity: 'error',
        figma: '',
      },
      {
        field: 'body.list[].extra',
        label: 'Extra',
        rule: 'required',
        when: { field: 'body.mode', is: ['b'] },
        severity: 'error',
        figma: '',
      },
    ];
    const root = { body: { mode: 'a', list: [{ q: '1', extra: 'x' }, { q: '2' }] } };
    expect(dropWhenOff(root, fields)).toEqual({ body: { mode: 'a', list: [{ q: '1' }, { q: '2' }] } });
    const on = { body: { mode: 'b', list: [{ q: '1', extra: 'x' }] } };
    expect(dropWhenOff(on, fields)).toBe(on);
  });
});

describe('Cook together: roles, together line, step tips and timer notes, ingredient amounts (owner, 3 Dec)', () => {
  const steps = [{ body: 'Boil the water.' }, { body: 'Cook the pasta.' }];
  const check = (body: Record<string, unknown>) => lines('do', 'cook-together', { catalog: {}, body });

  it('an existing recipe without the new fields passes as before, text ingredients included (textEntry)', () => {
    expect(check({ ingredients: ['Spaghetti, 200 g'], steps })).toEqual([]);
    expect(check({ ingredients: ['Spaghetti, 200 g', { name: '', amount: '1' }], steps })).toEqual([
      'body.ingredients[1].name: Ingredient: required. [error]',
    ]);
  });

  it('the new fields are checked when they are there', () => {
    expect(
      check({
        ingredients: [{ name: 'Spaghetti', amount: 'two hundred grams of dried pasta' }],
        roles: [{ title: 'Pasta dough', tasks: '' }],
        together: 'Rest, combine,\nplate up',
        steps: [
          { body: 'Boil the water.', who: 'both', minutes: 0, timerNote: 'Water boils' },
          { body: 'Cook the pasta.', who: 'me', tip: 'Salt it well.', minutes: 9, doneNote: 'Drain it.' },
        ],
      }),
    ).toEqual([
      'body.ingredients[0].amount: Amount: at most 24 characters, has 32. [error]',
      'body.roles: exactly 2 roles, has 1. [error]',
      'body.roles[0].tasks: Role tasks: required. [error]',
      'body.together: Together line: one line, no line breaks. [error]',
      'body.steps[0].who: Who does it: one of Role 1 · Role 2 · Together. [error]',
      'body.steps[0].minutes: Timer (minutes): 1 to 180. [error]',
    ]);
  });

  it('the server’s notInModel no longer lists the step role', () => {
    expect(t('cook-together').notInModel.join(' ')).not.toMatch(/Step role/);
  });
});
