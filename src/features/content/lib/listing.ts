// What Explore needs to list a live item (server explore/domain/release1.ts `liveEntry`, 7 Dec): a
// string `meta` and `duration` and a `vibes` list, besides title, category, minutes and where. An item
// without them still goes live but never reaches the app's Explore, so every save and import writes
// them: `duration` from the minutes when the time wasn't entered, `meta` and `vibes` empty.

type Json = Record<string, unknown>;

/** The time line for `m` minutes: "5 min", "1 hr", "1 hr 15 min"; empty when there is no time. */
export function durationOfMinutes(m: unknown): string {
  if (typeof m !== 'number' || !Number.isFinite(m) || m <= 0) return '';
  const n = Math.round(m);
  return n >= 60 ? `${Math.floor(n / 60)} hr${n % 60 ? ` ${n % 60} min` : ''}` : `${n} min`;
}

/** The catalog with the fields Explore needs to list it; fields already set stay as they are. */
export function withListingFields<T extends Json>(
  catalog: T,
): T & { meta: string; duration: string; vibes: unknown[] } {
  const duration =
    typeof catalog.duration === 'string' && catalog.duration.trim() ? catalog.duration : durationOfMinutes(catalog.minutes);
  return {
    ...catalog,
    meta: typeof catalog.meta === 'string' ? catalog.meta : '',
    duration,
    vibes: Array.isArray(catalog.vibes) ? catalog.vibes : [],
  };
}
