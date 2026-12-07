// Slots (date-slots): the result sentence that joins the three picks into one line (owner, 7 Dec).
// The app reads `body.deck.template` with {move}, {where} and {for} (one per reel, in order) and
// falls back to SLOTS_DEFAULT. The panel shows the tokens as {1}, {2} and {3}, so a game with its
// own reel labels (WHO / WHAT / HOW LONG) doesn't read as move, where, for; it saves the app's tokens.

export const SLOT_TOKENS = ['move', 'where', 'for'] as const;
/** The app's own sentence when an item has none. */
export const SLOTS_DEFAULT = '{move}, {where}, for {for}.';
export const SLOTS_SENTENCE_PATH = 'body.deck.template';
export const SLOTS_SENTENCE_MAX = 80;

/** {1} {2} {3} (as typed in the panel) → {move} {where} {for} (as the app reads them). */
export const sentenceToStored = (s: string) =>
  s.replace(/\{\s*([123])\s*\}/g, (_, n: string) => `{${SLOT_TOKENS[Number(n) - 1]}}`);

/** {move} {where} {for} → {1} {2} {3}, for the panel's field. */
export const sentenceToShown = (s: string) =>
  s.replace(/\{(move|where|for)\}/g, (_, k: (typeof SLOT_TOKENS)[number]) => `{${SLOT_TOKENS.indexOf(k) + 1}}`);

/** What's wrong with a stored sentence, or null. Blank is fine: the app uses its own. */
export function sentenceProblem(stored: string): string | null {
  const s = stored.trim();
  if (!s) return null;
  if (/[\r\n]/.test(s)) return 'Result sentence: one line.';
  if (s.length > SLOTS_SENTENCE_MAX) return `Result sentence: at most ${SLOTS_SENTENCE_MAX} characters.`;
  const tokens = s.match(/\{[^{}]*\}/g) ?? [];
  const stray = s.replace(/\{[^{}]*\}/g, '');
  const unknown = tokens.filter((t) => !SLOT_TOKENS.some((k) => t === `{${k}}`));
  if (unknown.length || /[{}]/.test(stray))
    return `Result sentence: only {1}, {2} and {3} go in braces${unknown.length ? ` (not ${sentenceToShown(unknown.join(' '))})` : ''}.`;
  const missing = SLOT_TOKENS.map((k, i) => (s.includes(`{${k}}`) ? null : `{${i + 1}}`)).filter(Boolean);
  if (missing.length) return `Result sentence: add ${missing.join(', ')}, so every reel's pick shows.`;
  return null;
}

/** The line the app shows for these three picks. */
export const slotsLine = (stored: string, picks: readonly [string, string, string]) =>
  (stored.trim() || SLOTS_DEFAULT).replace(
    /\{(move|where|for)\}/g,
    (_, k: (typeof SLOT_TOKENS)[number]) => picks[SLOT_TOKENS.indexOf(k)],
  );
