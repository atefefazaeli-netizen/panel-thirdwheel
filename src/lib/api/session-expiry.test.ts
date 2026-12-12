// QC 24 panel A3 (owner, 12 Dec: "sessions expire mid-work"): a 401 never drops an action silently.
// A write the ended session refused says it was not saved; a re-check the API could not answer
// (busy or unreachable) ends nothing.
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { db } from '@/mocks/db';
import { server } from '@/mocks/node';
import { p } from '@/mocks/utils';
import { useSession } from '@/stores/session';
import { signInAs } from '@/test/utils';
import { api, onSessionEnd, onUnsavedWrite, recheckSession, UNCONFIRMED_COPY } from './client';
import { type ApiError, errorMessage, SESSION_ENDED_UNSAVED_COPY } from './errors';

const unauthorized = () =>
  HttpResponse.json({ statusCode: 401, message: 'x', code: 'STAFF_SESSION_REQUIRED' }, { status: 401 });
const busy = () =>
  HttpResponse.json(
    { statusCode: 429, message: 'Too many requests', code: 'RATE_LIMITED', retryAt: new Date(0).toISOString() },
    { status: 429 },
  );

describe('401 mid-work (QC 24 panel A3)', () => {
  it('a write refused because the session ended is reported as not saved, and the sign-in screen is told', async () => {
    signInAs(['owner']);
    db().staff.sessions.clear();
    server.use(http.post(p('admin/thing'), unauthorized));
    const unsaved = vi.fn();
    const off = onUnsavedWrite(unsaved);
    const e = (await api.post('admin/thing', { a: 1 }).catch((x: unknown) => x)) as ApiError;
    off();
    expect(e.kind).toBe('unauthorized');
    expect(e.unsaved).toBe(true);
    expect(errorMessage(e)).toBe(SESSION_ENDED_UNSAVED_COPY);
    expect(unsaved).toHaveBeenCalledTimes(1);
    expect(useSession.getState().lostWrite).toBe(true);
  });

  it('a read refused the same way is not a lost change', async () => {
    signInAs(['owner']);
    db().staff.sessions.clear();
    const unsaved = vi.fn();
    const off = onUnsavedWrite(unsaved);
    const e = (await api.get('admin/stats').catch((x: unknown) => x)) as ApiError;
    off();
    expect(e.unsaved).toBe(false);
    expect(errorMessage(e)).toBe('Your session ended. Sign in again.');
    expect(unsaved).not.toHaveBeenCalled();
  });

  it('a re-check the API could not answer (429 twice) ends nothing and says the action was not done', async () => {
    signInAs(['owner']);
    server.use(http.post(p('admin/thing'), unauthorized), http.get(p('staff/auth/session'), busy));
    const ended = vi.fn();
    const off = onSessionEnd(ended);
    const e = (await api.post('admin/thing', {}).catch((x: unknown) => x)) as ApiError;
    off();
    expect(e.kind).toBe('unauthorized');
    expect(errorMessage(e)).toBe(UNCONFIRMED_COPY);
    expect(ended).not.toHaveBeenCalled();
    expect(useSession.getState().status).not.toBe('signedOut');
  });

  it('a re-check that was busy once is asked again, and the call then goes through', async () => {
    signInAs(['owner']);
    let calls = 0;
    let checks = 0;
    server.use(
      http.post(p('admin/thing'), () => {
        calls += 1;
        return calls === 1 ? unauthorized() : HttpResponse.json({ ok: true });
      }),
      http.get(p('staff/auth/session'), () => {
        checks += 1;
        return checks === 1 ? busy() : undefined;
      }),
    );
    await expect(api.post('admin/thing', {})).resolves.toEqual({ ok: true });
    expect(checks).toBe(2);
  });

  it('the session answer carries its end and the idle limit (servers after 12 Dec) into the store', async () => {
    signInAs(['owner']);
    const expiresAt = new Date(Date.now() + 3_600_000).toISOString();
    // Through the session listener: what the API sends goes into the store.
    server.use(
      http.get(p('staff/auth/session'), () =>
        HttpResponse.json({
          staff: useSession.getState().staff,
          csrfToken: 'csrf-x',
          restricted: null,
          expiresAt,
          idleMinutes: 60,
        }),
      ),
    );
    await recheckSession();
    expect(useSession.getState()).toMatchObject({ expiresAt, idleMinutes: 60 });
  });
});
