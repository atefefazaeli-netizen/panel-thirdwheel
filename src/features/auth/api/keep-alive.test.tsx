// QC 24 panel A3 (owner, 12 Dec: "sessions expire mid-work"): a panel in use keeps its session; the
// panel warns before the session's fixed end.
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useSession } from '@/stores/session';
import { SessionKeeper } from '../components/session-keeper';
import { EXPIRY_WARNING_MS, pingEvery, shouldPing, startKeepAlive } from './keep-alive';

afterEach(() => vi.useRealTimers());

describe('keep-alive (QC 24 panel A3)', () => {
  it('reads the session well inside the idle limit: a third of it, between 1 and 4 minutes', () => {
    expect(pingEvery(60)).toBe(4 * 60_000);
    expect(pingEvery(6)).toBe(2 * 60_000);
    expect(pingEvery(1)).toBe(60_000);
    expect(pingEvery(null)).toBe(4 * 60_000);
  });

  it('only when the panel was used since the last read', () => {
    expect(shouldPing({ lastActivity: 0, lastPing: 0, now: 600_000, every: 60_000 })).toBe(false);
    expect(shouldPing({ lastActivity: 10, lastPing: 0, now: 30_000, every: 60_000 })).toBe(false);
    expect(shouldPing({ lastActivity: 10, lastPing: 0, now: 60_000, every: 60_000 })).toBe(true);
  });

  it('a key press or click keeps it alive; an unused tab is left to time out', () => {
    vi.useFakeTimers();
    let t = 0;
    const target = new EventTarget();
    const ping = vi.fn(() => Promise.resolve());
    const stop = startKeepAlive({ every: () => 60_000, ping, target: target as Window, tickMs: 10_000, now: () => t });
    t = 120_000;
    vi.advanceTimersByTime(120_000);
    expect(ping).not.toHaveBeenCalled();
    t = 125_000;
    target.dispatchEvent(new Event('keydown'));
    t = 130_000;
    vi.advanceTimersByTime(10_000);
    expect(ping).toHaveBeenCalledTimes(1);
    t = 200_000;
    vi.advanceTimersByTime(70_000);
    expect(ping).toHaveBeenCalledTimes(1);
    stop();
    target.dispatchEvent(new Event('pointerdown'));
    t = 400_000;
    vi.advanceTimersByTime(200_000);
    expect(ping).toHaveBeenCalledTimes(1);
  });

  it('warns in the last 15 minutes before the session’s fixed end, not before', () => {
    useSession.setState({ expiresAt: new Date(Date.now() + EXPIRY_WARNING_MS + 60_000).toISOString() });
    const { unmount } = render(<SessionKeeper />);
    expect(screen.queryByRole('alert')).toBeNull();
    unmount();
    useSession.setState({ expiresAt: new Date(Date.now() + 10 * 60_000).toISOString() });
    render(<SessionKeeper />);
    expect(screen.getByRole('alert')).toHaveTextContent(/Your session ends at/);
    expect(screen.getByRole('button', { name: 'Sign in again now' })).toBeInTheDocument();
  });
});
