import { useCategories } from '../api/queries';
import { lineOf, type ExploreCategory } from '../lib/categories';

/** "Quiz › Laughs › Guess my answer · Quiz › All worlds › Easy start" (owner, 7 Dec). */
export function PlacementCell({ ids }: { ids: readonly string[] }) {
  const all = useCategories().data;
  if (!ids.length || !all) return null;
  const lines = ids
    .map((id) => all.find((x) => x.id === id))
    .filter((x): x is ExploreCategory => !!x)
    .map(lineOf);
  return <span className="line-clamp-2 text-xs text-muted-foreground">{lines.join(' · ')}</span>;
}
