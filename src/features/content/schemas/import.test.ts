import { describe, expect, it } from 'vitest';
import { normaliseImportItem, parseImport } from './import';

const good = {
  id: 'my-perfect-day',
  code: 'Q-2-01',
  pillar: 'quiz',
  kind: 'type-quiz',
  catalog: { title: 'My perfect day', where: ['home'] },
  body: { deck: { type: 'V-TX', questions: [] } },
};

describe('parseImport', () => {
  it('accepts an array and the { items } body', () => {
    expect(parseImport([good])).toMatchObject({ ok: true, rows: [{ id: 'my-perfect-day', problems: [] }] });
    expect(parseImport({ items: [good] })).toMatchObject({ ok: true });
  });

  it('rejects non-lists, empty lists and more than 200 items', () => {
    expect(parseImport({ nope: 1 })).toMatchObject({ ok: false });
    expect(parseImport([])).toMatchObject({ ok: false });
    expect(parseImport(Array.from({ length: 201 }, (_, i) => ({ ...good, id: `x-${i}` })))).toMatchObject({
      ok: false,
      error: expect.stringContaining('200'),
    });
  });

  it('flags item problems one by one and keeps the valid ones', () => {
    const res = parseImport([
      good,
      { ...good, id: 'Bad Id' },
      { ...good, id: 'needs-deck', body: {} },
      { ...good, id: 'turn', kind: 'quiz-turn', body: { cards: [] } },
      { ...good, id: 'wrong-pillar', pillar: 'do' },
      { ...good, id: 'my-perfect-day' },
    ]);
    if (!res.ok) throw new Error('expected ok');
    const by = Object.fromEntries(res.rows.map((r) => [r.id, r.problems]));
    expect(by['Bad Id']![0]).toMatch(/^id:/);
    expect(by['needs-deck']).toContain('body.deck: required for a type item, with a type');
    expect(by.turn).toContain('body.cards: at least one card');
    expect(by['wrong-pillar']![0]).toMatch(/not a do kind/);
    expect(res.rows[5]!.problems).toContain('Listed twice in this import');
    expect(res.rows.filter((r) => r.item).length).toBe(1);
  });
});

describe('data-entry ids and keys (owner, 2 Dec)', () => {
  it('a source id becomes the code, the id its lowercase form; the sheet’s keys land in the snapshot', () => {
    expect(
      normaliseImportItem({
        id: 'WAR-Q08',
        pillar: 'quiz',
        kind: 'type-quiz',
        title: 'Honest moments',
        description: 'Five honest moments',
        image: 'content/media/abc.png',
        interests: ['Creative'],
        time: '15–20 min',
        how_it_works: ['Read the card.', ' Swipe your answer. ', ''],
        body: { deck: { type: 'V-NH', statements: [] } },
      }),
    ).toEqual({
      id: 'war-q08',
      code: 'WAR-Q08',
      pillar: 'quiz',
      kind: 'type-quiz',
      catalog: {
        title: 'Honest moments',
        photo: 'content/media/abc.png',
        interests: ['Creative'],
        duration: '15–20 min',
        minutes: 20,
        howItWorks: ['Read the card.', 'Swipe your answer.'],
        meta: '',
        vibes: [],
      },
      body: { deck: { type: 'V-NH', statements: [] }, intro: 'Five honest moments' },
    });
  });

  it('fills meta, duration and vibes when missing, so Explore lists the item (7 Dec)', () => {
    const out = normaliseImportItem({
      ...good,
      catalog: { title: 'No time', where: ['home'], category: 'laughs', minutes: 5 },
    }) as { catalog: Record<string, unknown> };
    expect(out.catalog).toMatchObject({ meta: '', duration: '5 min', vibes: [] });
    const kept = normaliseImportItem({
      ...good,
      catalog: { title: 'Has them', minutes: 5, meta: '10 questions', duration: 'Under 5 min', vibes: ['fun'] },
    }) as { catalog: Record<string, unknown> };
    expect(kept.catalog).toMatchObject({ meta: '10 questions', duration: 'Under 5 min', vibes: ['fun'] });
  });

  it('keeps what the item already says, and a panel id as it is', () => {
    expect(normaliseImportItem({ ...good, title: 'Other', catalog: { title: 'Mine' } })).toMatchObject({
      id: 'my-perfect-day',
      code: 'Q-2-01',
      catalog: { title: 'Mine' },
    });
    const res = parseImport([{ ...good, id: 'WAR-Q01', code: undefined }]);
    expect(res).toMatchObject({ ok: true, rows: [{ id: 'war-q01', code: 'WAR-Q01', problems: [] }] });
  });

  it('the same code twice in one import is flagged', () => {
    const res = parseImport([
      { ...good, id: 'WAR-Q01', code: undefined },
      { ...good, id: 'other', code: 'WAR-Q01' },
    ]);
    if (!res.ok) throw new Error('expected ok');
    expect(res.rows[1]!.problems).toContain('Code WAR-Q01 is listed twice in this import');
  });

  it('How it works: at most 3 lines of 60 characters', () => {
    const res = parseImport([{ ...good, catalog: { ...good.catalog, howItWorks: ['a', 'b', 'c', 'd'] } }]);
    if (!res.ok) throw new Error('expected ok');
    expect(res.rows[0]!.problems).toEqual(['catalog.howItWorks: up to 3 lines of 60 characters']);
  });
});
