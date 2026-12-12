// QC 24 panel B8 (owner, 12 Dec): Scratch's dare count follows the content spec (5), so the panel
// no longer suggests 8. The app plays a 5-dare deck as 5 rounds (app scripts/tests/scratchFive12Dec).
import { describe, expect, it } from 'vitest';
import specJson from '@/mocks/data/content-limits.json';
import { isDroppedAdvice, isDroppedAdviceLine, withoutDroppedAdvice, type ContentLimitsSpec } from './limits';

describe('Scratch: 5 dares, no "8 dares" advice (QC 24 panel B8)', () => {
  const advice = {
    field: 'body.deck.dares',
    label: 'dares',
    rule: 'count',
    min: 8,
    severity: 'advice',
    figma: '8 dares per session',
  } as const;

  it('the 8-dare advice of a server before 2026-12-12.1 is dropped; the hard minimum of 5 stays', () => {
    expect(isDroppedAdvice(advice)).toBe(true);
    expect(isDroppedAdvice({ ...advice, severity: 'error', min: 5 })).toBe(false);
    expect(isDroppedAdvice({ ...advice, field: 'body.cards' })).toBe(false);
    const spec = specJson as unknown as ContentLimitsSpec;
    const withOld: ContentLimitsSpec = {
      ...spec,
      templates: spec.templates.map((t) =>
        t.template === 'scratch-and-do' ? { ...t, fields: [...t.fields, advice] } : t,
      ),
    };
    const dares = withoutDroppedAdvice(withOld)
      .templates.find((t) => t.template === 'scratch-and-do')!
      .fields.filter((f) => f.field === 'body.deck.dares');
    expect(dares.map((f) => [f.severity, f.min])).toEqual([['error', 5]]);
  });

  it('import lines: the 8-dare advice is left out, the 5-dare error is not', () => {
    expect(isDroppedAdviceLine('body.deck.dares: at least 8 dares, has 5.')).toBe(true);
    expect(isDroppedAdviceLine('body.deck.dares: at least 5 dares, has 3.')).toBe(false);
  });
});
