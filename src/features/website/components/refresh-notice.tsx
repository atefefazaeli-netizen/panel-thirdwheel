import { RotateCwIcon, TriangleAlertIcon } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useRefreshNow } from '../hooks/use-refresh-now';
import type { WebsiteRefresh } from '../api/types';

/** Shown after a publish whose refresh call failed: the content is published, the site is just behind. */
export function RefreshNotice({
  refresh,
  onRefreshed,
}: {
  refresh: WebsiteRefresh;
  onRefreshed: (r: WebsiteRefresh) => void;
}) {
  const now = useRefreshNow(onRefreshed);
  if (refresh.ok) return null;
  return (
    <Alert variant="warning">
      <TriangleAlertIcon />
      <AlertTitle>Published, but the website has not refreshed yet</AlertTitle>
      <AlertDescription className="flex flex-col items-start gap-2">
        {refresh.configured
          ? `${refresh.error ?? 'The website did not answer.'} Your change is saved and published; the site picks it up on its own within a few minutes.`
          : 'The server has no refresh address for the website, so the site picks the change up on its own within a few minutes.'}
        {refresh.configured && (
          <Button size="sm" variant="outline" disabled={now.pending} onClick={() => void now.run()}>
            <RotateCwIcon /> Refresh the website now
          </Button>
        )}
      </AlertDescription>
    </Alert>
  );
}
