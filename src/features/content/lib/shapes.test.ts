import { describe, expect, it } from 'vitest';
import { cardsToRounds, splitIngredient, upgradeShapes } from './shapes';

describe('older live decks open in the Batch 1 shape (server migration rules, 2 Dec)', () => {
  it('Pick a Card: rounds of 3, a short tail joins the last round; rounds 9 and deal go', () => {
    const card = (n: number) => ({ tag: `T${n}`, text: `Q${n}` });
    expect(cardsToRounds([1, 2, 3, 4, 5, 6, 7].map(card)).map((r) => r.cards.length)).toEqual([3, 4]);
    expect(cardsToRounds([1, 2].map(card)).map((r) => r.cards.length)).toEqual([2]);
    const s = upgradeShapes({
      body: {
        intro: 'x',
        deck: { type: 'pick-a-card', subtitle: 'Us', rounds: 9, deal: 3, cards: [1, 2, 3, 4, 5, 6].map(card) },
      },
    });
    expect(s.body.deck).toEqual({
      type: 'pick-a-card',
      subtitle: 'Us',
      perRound: 3,
      rounds: [{ cards: [card(1), card(2), card(3)] }, { cards: [card(4), card(5), card(6)] }],
    });
  });

  it('Timer: text challenges take the deck target (else 10), rounds goes; Draw & guess: text words', () => {
    expect(
      upgradeShapes({ body: { deck: { type: 'beat-the-clock', rounds: 6, target: 8, challenges: ['Name places'] } } })
        .body.deck,
    ).toEqual({ type: 'beat-the-clock', target: 8, challenges: [{ text: 'Name places', target: 8 }] });
    expect(
      upgradeShapes({ body: { deck: { type: 'beat-the-clock', challenges: ['A', { text: 'B', target: 3 }] } } }).body
        .deck,
    ).toEqual({
      type: 'beat-the-clock',
      challenges: [
        { text: 'A', target: 10 },
        { text: 'B', target: 3 },
      ],
    });
    expect(
      upgradeShapes({ body: { deck: { type: 'draw-it', words: ['Mop', { word: 'Oven', decoys: [] }] } } }).body.deck,
    ).toEqual({ type: 'draw-it', words: [{ word: 'Mop' }, { word: 'Oven', decoys: [] }] });
  });

  it('a deck already in the new shape, or another board, is returned as it is', () => {
    const s = { body: { deck: { type: 'pick-a-card', perRound: 3, rounds: [] } } };
    expect(upgradeShapes(s)).toBe(s);
    const q = { body: { deck: { type: 'V-TX', questions: [] } } };
    expect(upgradeShapes(q)).toBe(q);
  });
});

describe('Cook together ingredients as { name, amount } (owner, 3 Dec)', () => {
  const recipe = (body: Record<string, unknown>) => ({ catalog: { sub: 'Cook together' }, body });

  it('a text line splits at the last comma, like the app; objects stay as they are', () => {
    expect(splitIngredient('Salt and pepper, to taste')).toEqual({ name: 'Salt and pepper', amount: 'to taste' });
    expect(splitIngredient('Eggs')).toEqual({ name: 'Eggs' });
    const s = upgradeShapes(recipe({ ingredients: ['Spaghetti, 200 g', { name: 'Lemon', amount: '1' }], steps: [] }));
    expect(s.body.ingredients).toEqual([
      { name: 'Spaghetti', amount: '200 g' },
      { name: 'Lemon', amount: '1' },
    ]);
  });

  it('the same snapshot when there is nothing to change', () => {
    const s = recipe({ ingredients: [{ name: 'Lemon', amount: '1' }] });
    expect(upgradeShapes(s)).toBe(s);
  });

  it('the older need list becomes ingredients on a recipe only; other Do cards keep need', () => {
    expect(upgradeShapes(recipe({ need: ['Eggs, 4'] })).body).toEqual({ ingredients: [{ name: 'Eggs', amount: '4' }] });
    const outdoor = { catalog: { sub: 'Picnic' }, body: { need: ['Blanket'] } };
    expect(upgradeShapes(outdoor)).toBe(outdoor);
  });
});
