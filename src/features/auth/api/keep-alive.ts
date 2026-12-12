// QC 24 panel A3 (owner, 12 Dec: "sessions expire mid-work"): a staff session ends after
// STAFF_SESSION_IDLE_MINUTES without a call (60 by default) and, at the latest,
// STAFF_SESSION_MAX_HOURS after sign-in (12). Reading or typing a long draft makes no call, so the
// idle limit could end a session that was in use. While the panel is used (pointer, keys, wheel,
// touch), it reads the session every few minutes, well under the idle limit, which keeps it alive;
// a tab nobody uses still times out. The absolute end can't be moved: the panel warns before it.
import { api, SESSION_PATH } from '@/lib/api';

/** How often a panel in use reads the session: a third of the idle limit, between 1 and 4 minutes. */
export function pingEvery(idleMinutes: number | null | undefined): number {
  const idle = idleMinutes && idleMinutes > 0 ? idleMinutes * 60_000 : 60 * 60_000;
  return Math.max(60_000, Math.min(4 * 60_000, Math.floor(idle / 3)));
}

/** The warning shows this long before the session's absolute end. */
export const EXPIRY_WARNING_MS = 15 * 60_000;

/** Read the session now: the panel was used since the last read, and the interval has passed. */
export const shouldPing = (s: { lastActivity: number; lastPing: number; now: number; every: number }) =>
  s.lastActivity > s.lastPing && s.now - s.lastPing >= s.every;

const ACTIVITY = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;

/**
 * Starts the activity ping; returns the stop function. A failed read changes nothing here: a 401
 * goes through the client's session re-check (the session ends only when the API says it is gone).
 */
export function startKeepAlive(opts: {
  every: () => number;
  ping?: () => Promise<unknown>;
  target?: Pick<Window, 'addEventListener' | 'removeEventListener'>;
  tickMs?: number;
  now?: () => number;
}): () => void {
  const now = opts.now ?? Date.now;
  const target = opts.target ?? window;
  const ping = opts.ping ?? (() => api.get(SESSION_PATH));
  let lastActivity = 0;
  let lastPing = now();
  const mark = () => {
    lastActivity = now();
  };
  for (const e of ACTIVITY) target.addEventListener(e, mark, { passive: true, capture: true });
  const timer = setInterval(() => {
    const t = now();
    if (!shouldPing({ lastActivity, lastPing, now: t, every: opts.every() })) return;
    lastPing = t;
    void ping().catch(() => undefined);
  }, opts.tickMs ?? 30_000);
  return () => {
    clearInterval(timer);
    for (const e of ACTIVITY) target.removeEventListener(e, mark, { capture: true });
  };
}
