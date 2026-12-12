import { ClockAlertIcon } from 'lucide-react';
import * as React from 'react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useSession } from '@/stores/session';
import { EXPIRY_WARNING_MS, pingEvery, startKeepAlive } from '../api/keep-alive';
import { signOut } from '../api/session';

const timeFmt = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });

/**
 * QC 24 panel A3: keeps the staff session alive while the panel is used (keep-alive.ts), and warns
 * before its absolute end (the server's `expiresAt`), so nobody loses a draft to a sudden sign-in
 * screen. Renders nothing until the last 15 minutes.
 */
export function SessionKeeper() {
  const expiresAt = useSession((s) => s.expiresAt);
  const [now, setNow] = React.useState(() => Date.now());

  React.useEffect(() => startKeepAlive({ every: () => pingEvery(useSession.getState().idleMinutes) }), []);

  const end = expiresAt ? Date.parse(expiresAt) : NaN;
  const known = Number.isFinite(end);
  React.useEffect(() => {
    if (!known) return;
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, [known]);

  if (!known || end - now > EXPIRY_WARNING_MS) return null;
  return (
    <Alert role="alert" className="rounded-none border-x-0 border-t-0 border-warning/40 bg-warning-soft">
      <ClockAlertIcon />
      <AlertTitle>Your session ends at {timeFmt.format(end)}</AlertTitle>
      <AlertDescription>
        <p>
          Sign-ins last a fixed time. Save what you are working on now, then sign in again to keep working. Anything not
          saved when it ends is not kept.
        </p>
        <Button type="button" size="sm" variant="outline" className="mt-1 w-fit" onClick={() => void signOut()}>
          Sign in again now
        </Button>
      </AlertDescription>
    </Alert>
  );
}
