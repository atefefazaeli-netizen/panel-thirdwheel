import { toast } from 'sonner';
import { errorMessage } from '@/lib/api';
import { useRefreshWebsite } from '../api/queries';
import type { WebsiteRefresh } from '../api/types';

/** Asks the website again to read the published content, and says how it went. */
export function useRefreshNow(onDone?: (r: WebsiteRefresh) => void) {
  const refresh = useRefreshWebsite();
  const run = async () => {
    try {
      const r = await refresh.mutateAsync();
      onDone?.(r);
      if (r.ok) toast.success('The website is showing the published content.');
      else toast.error(r.error ?? 'The website did not refresh. It catches up on its own within a few minutes.');
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  return { run, pending: refresh.isPending };
}
