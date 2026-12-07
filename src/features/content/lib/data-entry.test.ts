import { describe, expect, it } from 'vitest';
import interests from '@/mocks/data/content-interests.json';
import specJson from '@/mocks/data/content-limits.json';
import type { InterestCatalog } from '../api/types';
import { convertDataEntry, convertEntry, isDataEntryFile } from './data-entry';
import { boardOf, checkLimits, withoutDroppedAdvice, type ContentLimitsSpec } from './limits';

// A made-up entry in the data-entry file's shape (v1, owner 2 Dec). Not real content.
const spec = withoutDroppedAdvice(specJson as unknown as ContentLimitsSpec);
const ctx = { spec, interests: interests as InterestCatalog };
const everyone = {
  couple_types: ['woman_man', 'two_women', 'two_men'],
  stages: ['new', 'building', 'long_term'],
  long_distance_only: false,
  living_together_only: false,
  parents_only: false,
};
const entry = (x: Record<string, unknown>) => ({
  type: 'quiz',
  category: '',
  variant: '',
  skin: 'normal',
  description: 'A line under the title.',
  image: `images/${String(x.id)}.png`,
  show_to: everyone,
  interests: [],
  works_apart: true,
  ...x,
});
const fits = (row: ReturnType<typeof convertEntry>) => {
  const i = row.item!;
  const board = boardOf({ code: i.code ?? null, pillar: i.pillar, kind: i.kind }, i);
  return checkLimits(spec, i.pillar, board, i).issues.map((x) => `${x.field}: ${x.message}`);
};
const five = (f: (n: number) => unknown) => Array.from({ length: 5 }, (_, i) => f(i + 1));

describe('the data-entry file (owner, 2 Dec)', () => {
  it('is told apart from an import list', () => {
    expect(isDataEntryFile({ version: 'v1', items: [entry({ id: 'A-Q01', template: 'Pick one', content: {} })] })).toBe(
      true,
    );
    expect(isDataEntryFile({ items: [{ id: 'x', pillar: 'quiz', kind: 'type-quiz', catalog: {} }] })).toBe(false);
  });

  it('Never have I ever with its own answers and top lines, in Warm-up', () => {
    const row = convertEntry(
      entry({
        id: 'WAR-T08',
        world: 'Warm-up',
        template: 'Never have I ever',
        variant: 'Custom answers',
        title: 'Small temptations',
        content: {
          cards: five((n) => ({
            overline: n === 1 ? 'BE HONEST…' : '',
            text: `Card ${n}`,
            left_answer: n === 1 ? 'Hand back' : 'Never',
            right_answer: n === 1 ? 'Keep it' : 'I have',
          })),
        },
      }),
      ctx,
    );
    expect(row.problems).toEqual([]);
    expect(row.lost).toEqual([]);
    expect(row.image).toBe('WAR-T08.png');
    expect(row.item).toMatchObject({
      id: 'war-t08',
      code: 'WAR-T08',
      pillar: 'quiz',
      kind: 'type-quiz',
      catalog: {
        title: 'Small temptations',
        category: 'warm-up',
        screen: 'V-NH',
        meta: '5 statements',
        play: 'one-phone',
      },
      body: { intro: 'A line under the title.' },
    });
    const st = (row.item!.body!.deck as { statements: object[] }).statements;
    expect(st[0]).toEqual({ q: 'Card 1', overline: 'BE HONEST…', left: 'Hand back', right: 'Keep it' });
    // The app's own Never / I have aren't saved.
    expect(st[1]).toEqual({ q: 'Card 2' });
    expect(fits(row)).toEqual([]);
  });

  it('Partner picks: helper lines kept; no ending in the entry means Pick a favourite, said so', () => {
    const row = convertEntry(
      entry({
        id: 'US-T10',
        world: 'Us two',
        category: 'What I love about you',
        template: 'Open answer',
        variant: 'Partner picks',
        title: 'Three thank-yous',
        content: { prompts: five((n) => ({ question: `Question ${n}`, helper: n === 1 ? 'Write three.' : '' })) },
      }),
      ctx,
    );
    expect(row.problems).toEqual([]);
    expect(row.template).toBe('partner-picks');
    expect(row.item!.catalog).toMatchObject({ category: 'us', sub: 'Appreciation', screen: 'partner-picks' });
    expect(row.item!.body!.deck).toMatchObject({
      type: 'partner-picks',
      ending: 'favourite',
      prompts: [{ q: 'Question 1', helper: 'Write three.' }, { q: 'Question 2' }, {}, {}, {}],
    });
    expect(row.filled).toContain('Ending: Pick a favourite (the entry doesn’t say)');
    expect(fits(row)).toEqual([]);
  });

  it('Pick a Card in the Spicy world: the light game, adults with Spicy on; rounds kept as they are', () => {
    const row = convertEntry(
      entry({
        id: 'SPI-T01',
        type: 'game',
        world: 'Spicy',
        template: 'Card deck',
        variant: 'Pick a Card',
        title: 'Slowly',
        interests: ['Creative'],
        content: { rounds: five(() => [1, 2, 3].map((k) => ({ tag: `Tag ${k}`, question: `Q${k}` }))) },
      }),
      ctx,
    );
    expect(row.problems).toEqual([]);
    expect(row.item).toMatchObject({
      pillar: 'do',
      kind: 'do-home',
      catalog: {
        category: 'nights-in',
        alsoPillars: [{ pillar: 'play', category: 'spicy' }],
        only: 'spicy',
        skin: 'light',
        interests: ['Creative'],
        meta: '5 rounds',
      },
      body: { deck: { type: 'pick-a-card', perRound: 3 } },
    });
    expect((row.item!.body!.deck as { rounds: { cards: unknown[] }[] }).rounds[0]!.cards[0]).toEqual({
      tag: 'Tag 1',
      text: 'Q1',
    });
    expect(fits(row)).toEqual([]);
  });

  it('skin “spicy” on Pick a Card, Act It Out or Slots: the Spicy look (owner, 3 Dec), in the Spicy world only', () => {
    const rounds = five(() => [1, 2, 3].map((k) => ({ tag: `Tag ${k}`, question: `Q${k}` })));
    const row = convertEntry(
      entry({
        id: 'SPI-T21',
        type: 'game',
        world: 'Spicy',
        skin: 'spicy',
        template: 'Card deck',
        variant: 'Pick a Card',
        title: 'After dark',
        content: { rounds },
      }),
      ctx,
    );
    expect(row.problems).toEqual([]);
    expect(row.item!.catalog).toMatchObject({
      category: 'nights-in',
      alsoPillars: [{ pillar: 'play', category: 'spicy' }],
      only: 'spicy',
    });
    expect(row.item!.catalog.skin).toBeUndefined();
    expect(fits(row)).toEqual([]);

    const slots = convertEntry(
      entry({
        id: 'SPI-T22',
        type: 'game',
        world: 'Spicy',
        skin: 'spicy',
        template: 'Slots',
        title: 'Reels',
        content: { reels: { move: ['a', 'b', 'c', 'd'], where: ['1', '2', '3', '4'], for: ['w', 'x', 'y', 'z'] } },
      }),
      ctx,
    );
    expect(slots.problems).toEqual([]);
    expect(fits(slots)).toEqual([]);

    const elsewhere = convertEntry(
      entry({
        id: 'LAU-T23',
        type: 'game',
        world: 'Laughs',
        skin: 'spicy',
        template: 'Slots',
        title: 'x',
        content: {},
      }),
      ctx,
    );
    expect(elsewhere.problems).toContain('world: a Spicy game sits in the Spicy world, not Laughs.');
    const noLook = convertEntry(
      entry({
        id: 'SPI-T24',
        type: 'game',
        world: 'Spicy',
        skin: 'spicy',
        template: 'Scratch',
        title: 'x',
        content: {},
      }),
      ctx,
    );
    expect(noLook.problems).toEqual(['Scratch has no Spicy version.']);
  });

  it('stages (owner, 6 Dec): new, building and long_term become 0-1, 1-5 and 5+; all three is every couple', () => {
    const some = convertEntry(
      entry({
        id: 'KNO-T30',
        world: 'Know Me',
        category: 'A little about me',
        template: 'Pick one',
        title: 'Early days',
        show_to: { ...everyone, stages: ['new', 'building'] },
        content: { questions: five((n) => ({ question: `Q${n}`, options: ['a', 'b', 'c'] })) },
      }),
      ctx,
    );
    expect(some.problems).toEqual([]);
    expect(some.item!.catalog).toMatchObject({ stages: ['0-1', '1-5'] });
    const all = convertEntry(
      entry({
        id: 'KNO-T31',
        world: 'Know Me',
        category: 'A little about me',
        template: 'Pick one',
        title: 'Any stage',
        content: { questions: five((n) => ({ question: `Q${n}`, options: ['a', 'b', 'c'] })) },
      }),
      ctx,
    );
    expect(all.item!.catalog).not.toHaveProperty('stages');
    const odd = convertEntry(
      entry({
        id: 'KNO-T32',
        world: 'Know Me',
        category: 'A little about me',
        template: 'Pick one',
        title: 'x',
        show_to: { ...everyone, stages: ['dating'] },
        content: { questions: five((n) => ({ question: `Q${n}`, options: ['a', 'b', 'c'] })) },
      }),
      ctx,
    );
    expect(odd.problems).toContain('show_to.stages: “dating” (new, building or long_term)');
  });

  it('a game’s tabs (owner, 6 Dec): Play only is stored on Play; Do only has no Play world; left out is both', () => {
    const reels = { move: ['a', 'b', 'c', 'd'], where: ['1', '2', '3', '4'], for: ['w', 'x', 'y', 'z'] };
    const game = (x: Record<string, unknown>) =>
      convertEntry(entry({ type: 'game', template: 'Slots', title: 'Reels', content: { reels }, ...x }), ctx);
    const playOnly = game({ id: 'LAU-T40', world: 'Laughs', tabs: ['play'] });
    expect(playOnly.problems).toEqual([]);
    expect(playOnly.item).toMatchObject({ pillar: 'play', kind: 'type-play' });
    expect(playOnly.item!.catalog).toMatchObject({ category: 'laughs', screen: 'date-slots' });
    expect(playOnly.item!.catalog).not.toHaveProperty('sub');
    expect(playOnly.item!.catalog).not.toHaveProperty('alsoPillars');
    expect(fits(playOnly)).toEqual([]);

    const doOnly = game({ id: 'LAU-T41', world: 'Laughs', tabs: ['do'] });
    expect(doOnly.problems).toEqual([]);
    expect(doOnly.item).toMatchObject({ pillar: 'do', kind: 'do-home' });
    expect(doOnly.item!.catalog).toMatchObject({ category: 'nights-in', sub: 'From your quizzes' });
    expect(doOnly.item!.catalog).not.toHaveProperty('alsoPillars');
    expect(doOnly.lost).toContain('world: “Laughs” (a game on Do only sits in Nights in)');

    const both = game({ id: 'LAU-T42', world: 'Laughs' });
    expect(both.item).toMatchObject({ pillar: 'do' });
    expect(both.item!.catalog).toMatchObject({ alsoPillars: [{ pillar: 'play', category: 'laughs' }] });

    const spicy = game({ id: 'SPI-T43', world: 'Spicy', skin: 'spicy', tabs: ['play'] });
    expect(spicy.problems).toEqual([]);
    expect(spicy.item).toMatchObject({ pillar: 'play', kind: 'type-play' });
    expect(spicy.item!.catalog).toMatchObject({ category: 'spicy', only: 'spicy' });

    expect(game({ id: 'LAU-T44', world: 'Laughs', tabs: ['quiz'] }).problems).toEqual([
      'tabs: “quiz” (play, do or both)',
      'tabs: a game needs Play, Do or both.',
    ]);
  });

  it('Slots: reel_labels and sentence (owner, 7 Dec); a sentence missing a reel is a problem', () => {
    const reels = { move: ['a', 'b', 'c', 'd'], where: ['1', '2', '3', '4'], for: ['w', 'x', 'y', 'z'] };
    const own = convertEntry(
      entry({
        id: 'FUT-T21',
        type: 'game',
        world: 'Us two',
        template: 'Slots',
        title: 'Who what how long',
        content: { reels, reel_labels: ['Who', 'What', 'How long'], sentence: '{1} {2} for {3}' },
      }),
      ctx,
    );
    expect(own.problems).toEqual([]);
    expect(own.lost).toEqual([]);
    const deck = own.item!.body!.deck as { reels: { label: string }[]; template: string };
    expect(deck.reels.map((r) => r.label)).toEqual(['Who', 'What', 'How long']);
    expect(deck.template).toBe('{move} {where} for {for}');
    expect(fits(own)).toEqual([]);

    const bad = convertEntry(
      entry({
        id: 'FUT-T22',
        type: 'game',
        world: 'Us two',
        template: 'Slots',
        title: 'Two reels only',
        content: { reels, reel_labels: ['Who', 'What'], sentence: '{1} and {2}' },
      }),
      ctx,
    );
    expect(bad.problems).toEqual([
      'reel_labels: three labels, one per reel (move, where, for order)',
      "sentence: add {3}, so every reel's pick shows.",
    ]);

    // The content pack's names (owner, 7 Dec): result_line, labels of at most 9, words of at most 18.
    const pack = convertEntry(
      entry({
        id: 'FUT-T23',
        type: 'game',
        world: 'Us two',
        template: 'Slots',
        title: 'Guess the Touch',
        content: {
          reels: { ...reels, for: ['w', 'x', 'y', 'a word far too long here'] },
          reel_labels: ['TOUCH WITH', 'SPOT', 'RULE'],
          result_line: 'Touch {2} with {1}. {3}.',
        },
      }),
      ctx,
    );
    expect(pack.problems).toEqual(['reel_labels[0]: “TOUCH WITH” is 10 characters; at most 9 fit on the reel.']);
    expect(pack.item).toBeNull();
    const fixed = convertEntry(
      entry({
        id: 'FUT-T24',
        type: 'game',
        world: 'Us two',
        template: 'Slots',
        title: 'Guess the Touch',
        content: {
          reels: { ...reels, for: ['w', 'x', 'y', 'a word far too long here'] },
          reel_labels: ['TOUCH', 'SPOT', 'RULE'],
          result_line: 'Touch {2} with {1}. {3}.',
        },
      }),
      ctx,
    );
    expect(fixed.problems).toEqual([]);
    expect((fixed.item!.body!.deck as { template: string }).template).toBe('Touch {where} with {move}. {for}.');
    expect(fits(fixed).join(' ')).toMatch(/Reel word: at most 18 characters, has 24/);
  });

  it('Slots reels, Timer challenges, Draw & guess wrong answers and Act It Out words map across', () => {
    const slots = convertEntry(
      entry({
        id: 'SPI-T11',
        type: 'game',
        world: 'Spicy',
        template: 'Slots',
        title: 'Reels',
        content: {
          reels: {
            move: ['a', 'b', 'c', 'd', 'e', 'f'],
            where: ['1', '2', '3', '4', '5'],
            for: ['x', 'y', 'z', 'w', 'v'],
          },
        },
      }),
      ctx,
    );
    expect(slots.problems).toEqual([]);
    expect(
      (slots.item!.body!.deck as { reels: { label: string; words: string[] }[] }).reels.map((r) => [
        r.label,
        r.words.length,
      ]),
    ).toEqual([
      ['MOVE', 6],
      ['WHERE', 5],
      ['FOR', 5],
    ]);
    expect(slots.item!.catalog.meta).toBe('');
    expect(fits(slots)).toEqual([]);

    const timer = convertEntry(
      entry({
        id: 'FUT-T13',
        type: 'game',
        world: 'Future',
        template: 'Timer challenge',
        title: 'Fast',
        content: { seconds: 60, challenges: [{ text: 'Name 8 places.', rule: 'Take turns.', target: 8 }] },
      }),
      ctx,
    );
    expect(timer.item!.body!.deck).toEqual({
      type: 'beat-the-clock',
      seconds: 60,
      challenges: [{ text: 'Name 8 places.', rule: 'Take turns.', target: 8 }],
    });
    expect(fits(timer)).toEqual([]);

    const draw = convertEntry(
      entry({
        id: 'REA-T16',
        type: 'game',
        world: 'Real Life',
        template: 'Draw & guess',
        title: 'Home',
        content: { words: Array.from({ length: 6 }, (_, i) => ({ word: `W${i}`, decoys: ['a', 'b', 'c'] })) },
      }),
      ctx,
    );
    expect(fits(draw)).toEqual([]);

    const act = convertEntry(
      entry({
        id: 'REA-T03',
        type: 'game',
        world: 'Real Life',
        template: 'Card deck',
        variant: 'Act It Out',
        title: 'Chores',
        content: { words_to_act: ['a', 'b', 'c', 'd', 'e', 'f'] },
      }),
      ctx,
    );
    expect(act.item!.body!.deck).toEqual({
      type: 'act-it-out',
      prompts: ['a', 'b', 'c', 'd', 'e', 'f'].map((answer) => ({ answer })),
      seconds: 45,
    });
    expect(act.filled).toContain('Seconds per turn: 45 (the entry doesn’t say)');
    expect(fits(act)).toEqual([]);
  });

  it('You or Me cards that already say “Who’s more likely to…” get no question line', () => {
    const row = convertEntry(
      entry({
        id: 'LAU-T25',
        world: 'Laughs',
        category: 'Hot Takes',
        template: 'You or Me',
        title: 'Disasters',
        content: { questions: five((n) => `Who's more likely to trip ${n}?`) },
      }),
      ctx,
    );
    expect(row.item!.body).toMatchObject({ deck: { type: 'swipe-to-choose', ask: '' } });
    expect(fits(row)).toEqual([]);
  });

  it('says what an entry would lose, and what can’t be imported at all', () => {
    const lossy = convertEntry(
      entry({
        id: 'KNO-T01',
        world: 'Know Me',
        category: 'A little about me',
        template: 'Pick one',
        title: 'Lossy',
        show_to: { ...everyone, stages: ['new'], living_together_only: true },
        mood: 'cosy',
        content: {
          questions: five((n) => ({ overline: n === 1 ? 'FIRST' : '', question: `Q${n}`, options: ['a', 'b', 'c'] })),
          extra: 'x',
        },
      }),
      ctx,
    );
    expect(lossy.problems).toEqual([]);
    expect(lossy.item!.catalog).toMatchObject({ stages: ['0-1'] });
    expect(lossy.lost).toEqual([
      'show_to.living_together_only (no such setting yet; it would show to every couple)',
      'questions[0].overline: “FIRST” (this template has no place for it)',
      'content.extra (this template has no place for it)',
      'mood (not a data-entry field the panel knows)',
    ]);

    const bad = convertDataEntry(
      {
        version: 'v3',
        how_it_works: [{ template: 'Pick one', mode: 'Just me', steps: ['a'] }],
        items: [
          entry({
            id: 'bad id',
            world: 'Laughs',
            category: 'Hot Takes',
            template: 'Pick one',
            title: 'x',
            content: {},
          }),
          entry({ id: 'LAU-T02', world: 'Nowhere', template: 'Pick one', title: 'x', content: {} }),
          entry({
            id: 'LAU-T03',
            world: 'Laughs',
            category: 'Hot Takes',
            template: 'Charades',
            title: 'x',
            content: {},
          }),
          entry({
            id: 'LAU-T04',
            world: 'Laughs',
            category: 'Hot Takes',
            template: 'Pick one',
            title: 'x',
            interests: ['Knitting?'],
            content: {},
          }),
          entry({
            id: 'LAU-T04',
            world: 'Laughs',
            category: 'Hot Takes',
            template: 'Pick one',
            title: 'x',
            content: {},
          }),
        ],
      },
      ctx,
    );
    expect(bad.fileNotes[0]).toMatch(/^File version “v3”/);
    expect(bad.fileNotes[1]).toMatch(/^how_it_works: 1 steps per template and play mode are not imported/);
    expect(bad.rows.map((r) => r.problems[0])).toEqual([
      'id: “bad id” isn’t like WAR-Q01.',
      'world: “Nowhere” isn’t one of the app’s worlds.',
      'Template “Charades” isn’t one of the content guide’s templates.',
      'interests: “Knitting?” aren’t the app’s interests or groups.',
      'LAU-T04 is listed twice in this file.',
    ]);
    expect(bad.rows.every((r) => r.item === null)).toBe(true);
  });
});

describe('what Explore needs to list an entry (7 Dec)', () => {
  const nh = (x: Record<string, unknown> = {}) =>
    entry({
      id: 'WAR-T09',
      world: 'Warm-up',
      template: 'Never have I ever',
      title: 'Small things',
      content: { cards: five((n) => ({ text: `Card ${n}` })) },
      ...x,
    });

  it('an entry without a time still gets meta, a time line from its minutes and vibes', () => {
    const c = convertEntry(nh(), ctx).item!.catalog as Record<string, unknown>;
    expect(typeof c.meta).toBe('string');
    expect(c.duration).toBe(`${String(c.minutes)} min`);
    expect(c.vibes).toEqual([]);
  });

  it('an entry with a time keeps it', () => {
    const c = convertEntry(nh({ time: '10–15 min' }), ctx).item!.catalog as Record<string, unknown>;
    expect(c).toMatchObject({ duration: '10–15 min', minutes: 15 });
  });
});
