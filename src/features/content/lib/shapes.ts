// Older deck shapes, brought up to the Batch 1 shapes when an item opens (owner, 2 Dec). The server's
// migration 20261202-10-batch1-shapes converts drafts only; live content keeps its older shape,
// because installed phone builds still read it. So an item with only live content in an older shape
// is converted here, by the same rules, before the form shows it. Saving writes the new shape as a
// draft, and it goes live only when a clinician approves it.

import type { ContentSnapshot } from '../api/types';

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v);

/** Flat cards in rounds of 3; a short tail joins the last round (7 cards: 3 + 4). */
export function cardsToRounds(cards: unknown[]): { cards: unknown[] }[] {
  const rounds: unknown[][] = [];
  for (let i = 0; i < cards.length; i += 3) rounds.push(cards.slice(i, i + 3));
  const last = rounds[rounds.length - 1];
  if (rounds.length > 1 && last && last.length < 3) rounds[rounds.length - 2]!.push(...rounds.pop()!);
  return rounds.map((r) => ({ cards: r }));
}

/** The deck in its Batch 1 shape; the same object when nothing changes. */
export function upgradeDeck(deck: Json): Json {
  switch (deck.type) {
    case 'pick-a-card': {
      if (!Array.isArray(deck.cards) || Array.isArray(deck.rounds)) return deck;
      const { cards, deal: _deal, rounds: _rounds, ...rest } = deck;
      return { ...rest, perRound: 3, rounds: cardsToRounds(cards as unknown[]) };
    }
    case 'beat-the-clock': {
      const list = Array.isArray(deck.challenges) ? (deck.challenges as unknown[]) : null;
      if (!list || !list.some((c) => typeof c === 'string')) return deck;
      const target = typeof deck.target === 'number' ? deck.target : 10;
      const { rounds: _rounds, ...rest } = deck;
      return { ...rest, challenges: list.map((c) => (typeof c === 'string' ? { text: c, target } : c)) };
    }
    case 'draw-it': {
      const list = Array.isArray(deck.words) ? (deck.words as unknown[]) : null;
      if (!list || !list.some((w) => typeof w === 'string')) return deck;
      return { ...deck, words: list.map((w) => (typeof w === 'string' ? { word: w } : w)) };
    }
    default:
      return deck;
  }
}

/** The snapshot with its deck in the Batch 1 shape (the same snapshot when nothing changes). */
export function upgradeShapes<T extends Pick<ContentSnapshot, 'body'>>(snapshot: T): T {
  const body = isObj(snapshot.body) ? snapshot.body : null;
  if (!body || !isObj(body.deck)) return snapshot;
  const deck = upgradeDeck(body.deck);
  return deck === body.deck ? snapshot : { ...snapshot, body: { ...body, deck } };
}
