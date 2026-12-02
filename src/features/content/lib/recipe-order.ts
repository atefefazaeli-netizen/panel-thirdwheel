import type { ContentSummary } from '../api/types';

/** Cook together recipes live under Do › Nights in, sub "Cook together" (entry.ts NIGHTS_IN_COOK). */
export const RECIPE_QUERY = { category: 'nights-in', sub: 'Cook together' } as const;

export type RecipeSort = 'order' | 'title';

/**
 * The server's tie-break order (ADMIN_API.md › Content order): numbered recipes ascending, then
 * recipes with no number, then the item id. `title` sorts by name for finding one.
 */
export function sortRecipes(rows: readonly ContentSummary[], by: RecipeSort, desc = false): ContentSummary[] {
  const out = [...rows].sort((a, b) => {
    if (by === 'title') return a.title.localeCompare(b.title);
    const oa = a.order ?? null;
    const ob = b.order ?? null;
    if (oa !== ob) {
      if (oa === null) return 1;
      if (ob === null) return -1;
      return oa - ob;
    }
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  return desc ? out.reverse() : out;
}

/** Numbers used by more than one recipe. Allowed by the server, shown so the team can decide. */
export function duplicateOrders(rows: readonly ContentSummary[]): Set<number> {
  const seen = new Map<number, number>();
  for (const r of rows) if (typeof r.order === 'number') seen.set(r.order, (seen.get(r.order) ?? 0) + 1);
  return new Set([...seen].filter(([, n]) => n > 1).map(([o]) => o));
}

/** Missing numbers between 1 and the highest used, as ranges: "4", "7–9". */
export function orderGaps(rows: readonly ContentSummary[]): string[] {
  const used = new Set(rows.map((r) => r.order).filter((o): o is number => typeof o === 'number'));
  if (!used.size) return [];
  const max = Math.max(...used);
  const gaps: string[] = [];
  let start: number | null = null;
  for (let n = 1; n <= max + 1; n++) {
    const missing = n <= max && !used.has(n);
    if (missing && start === null) start = n;
    if (!missing && start !== null) {
      gaps.push(start === n - 1 ? String(start) : `${start}–${n - 1}`);
      start = null;
    }
  }
  return gaps;
}

/** The server sends `order` on list rows only once it has the 1 Dec update. */
export const serverSendsOrder = (rows: readonly ContentSummary[]) => rows.every((r) => r.order !== undefined);
