import { StatusBadge } from '@/components/shared';
import type { WebsiteDocument } from '../api/types';

/** Where a document stands: edits not saved yet, a saved draft that is not published, or published. */
export function DocumentState({ doc, dirty = false }: { doc: WebsiteDocument; dirty?: boolean }) {
  if (dirty) return <StatusBadge status="editing" label="Unsaved edits" />;
  if (doc.changed.length) return <StatusBadge status="in_review" label="Draft not published" />;
  return <StatusBadge status="published" label="Published" />;
}
