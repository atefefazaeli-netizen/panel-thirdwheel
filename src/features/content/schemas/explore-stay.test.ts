import { describe, expect, it } from 'vitest';
import seed from '@/mocks/data/content-seed.json';
import type { ContentSnapshot } from '../api/types';
import { editorSchema, exploreStayDefault, formToSnapshot, snapshotToForm } from './editor';

type SeedItem = { id: string; kind: string; catalog: ContentSnapshot['catalog']; body: ContentSnapshot['body'] };
const items = seed as unknown as SeedItem[];

// Owner D11 (9 Dec): "Always show in Explore" vs "Move to Past Plans after done" (catalog.explore).
describe('catalog.explore (D11)', () => {
  it('defaults per type, like the API: Play games and Do game boards stay, the rest moves to Past plans', () => {
    expect(exploreStayDefault({ pillar: 'play', kind: 'type-play' })).toBe('always');
    expect(exploreStayDefault({ pillar: 'do', kind: 'do-home', screen: 'rock-paper-scissors' })).toBe('always');
    expect(exploreStayDefault({ pillar: 'do', kind: 'do-home', deckType: 'beat-the-clock' })).toBe('always');
    expect(exploreStayDefault({ pillar: 'quiz', kind: 'type-quiz' })).toBe('untilDone');
    expect(exploreStayDefault({ pillar: 'do', kind: 'do-home', screen: 'Do 1' })).toBe('untilDone');
  });

  it('is read, saved only when set, and left out when unset (seeded items round-trip unchanged)', () => {
    const it0 = items[0]!;
    const form = snapshotToForm({ catalog: it0.catalog, body: it0.body });
    expect(form.catalog.explore).toBeNull();
    expect(formToSnapshot(form).catalog).not.toHaveProperty('explore');
    const set = formToSnapshot({ ...form, catalog: { ...form.catalog, explore: 'always' } });
    expect(set.catalog.explore).toBe('always');
    expect(snapshotToForm(set).catalog.explore).toBe('always');
    expect(snapshotToForm({ catalog: { ...it0.catalog, explore: 'sometimes' }, body: it0.body }).catalog.explore).toBeNull();
    expect(editorSchema(it0.kind).safeParse({ ...form, catalog: { ...form.catalog, explore: 'untilDone' } }).success).toBe(true);
  });
});
