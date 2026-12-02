import { describe, expect, it } from 'vitest';
import type { ContentSummary } from '../api/types';
import { duplicateOrders, orderGaps, serverSendsOrder, sortRecipes } from './recipe-order';
import { detailsToFieldErrors } from './review';

const row = (id: string, order: number | null | undefined) => ({ id, title: id, order }) as ContentSummary;

describe('recipe order', () => {
  const rows = [row('b', null), row('c', 2), row('a', 2), row('d', 5), row('e', null)];

  it('sorts like the server: numbers ascending, ties by id, no number last', () => {
    expect(sortRecipes(rows, 'order').map((r) => r.id)).toEqual(['a', 'c', 'd', 'b', 'e']);
    expect(sortRecipes(rows, 'order', true).map((r) => r.id)).toEqual(['e', 'b', 'd', 'c', 'a']);
  });

  it('finds duplicates and gaps', () => {
    expect([...duplicateOrders(rows)]).toEqual([2]);
    expect(orderGaps(rows)).toEqual(['1', '3–4']);
    expect(orderGaps([row('x', null)])).toEqual([]);
  });

  it('knows when the server sends the order', () => {
    expect(serverSendsOrder(rows)).toBe(true);
    expect(serverSendsOrder([row('x', undefined)])).toBe(false);
  });

  it('maps the server’s catalog.order error to its field', () => {
    expect(detailsToFieldErrors(['catalog.order: a whole number from 1 to 9999']).mapped).toEqual([
      { path: 'catalog.order', message: 'a whole number from 1 to 9999 (server)' },
    ]);
  });
});
