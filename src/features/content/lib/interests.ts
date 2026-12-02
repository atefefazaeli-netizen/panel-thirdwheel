import type { InterestCatalog } from '../api/types';

/** Every value catalog.interests takes: each group's name, then its interests, as the server lists them. */
export const interestValues = (c: InterestCatalog) => c.groups.flatMap((g) => [g.name, ...g.items]);

/** Recipe tags (lowercase) as the server spells the interests, for catalog.interests. */
export const interestLabels = (c: InterestCatalog, tags: readonly string[]) =>
  c.groups.flatMap((g) => g.items).filter((x) => tags.includes(x.trim().toLowerCase()));
