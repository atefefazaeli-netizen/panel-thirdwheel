import { describe, expect, it } from 'vitest';
import specJson from '@/mocks/data/content-limits.json';
import { GUIDE_TEMPLATES } from '../lib/guide';
import { boardOf, checkLimits, createRecipe, recipeCatalog, templateOf, type ContentLimitsSpec } from '../lib/limits';
import { editorSchema, rawIssues, snapshotToForm } from '../schemas/editor';
import { SAMPLE_TEST_ITEMS } from './test-items';

const spec = specJson as unknown as ContentLimitsSpec;
const boardOfItem = (i: (typeof SAMPLE_TEST_ITEMS)[number]) =>
  boardOf({ code: i.code ?? null, pillar: i.pillar, kind: i.kind }, { catalog: i.catalog, body: i.body });

describe('sample test items (one per template of the content guide)', () => {
  it('cover every template a new item can start from, in both skins where the template has them', () => {
    const boards = new Set(SAMPLE_TEST_ITEMS.map(boardOfItem));
    const startable = GUIDE_TEMPLATES.flatMap((g) => g.variants.map((v) => v.template)).filter((k) => {
      const t = templateOf(spec, k);
      return t && 'recipe' in createRecipe(t);
    });
    for (const k of startable) expect(boards, k).toContain(k);
    const spicy = SAMPLE_TEST_ITEMS.filter((i) => i.catalog.only === 'spicy').map(boardOfItem);
    expect(spicy.sort()).toEqual(['hold-the-heart', 'never-have-i-ever', 'open-answer', 'pick-one', 'spin-the-bottle']);
  });

  it('are marked as test entries', () => {
    for (const i of SAMPLE_TEST_ITEMS) {
      expect(i.id, i.id).toMatch(/^test-[a-z0-9-]+$/);
      expect(String(i.catalog.title), i.id).toMatch(/^TEST · /);
      expect(i.code ?? null).toBeNull();
    }
    expect(new Set(SAMPLE_TEST_ITEMS.map((i) => i.id)).size).toBe(SAMPLE_TEST_ITEMS.length);
  });

  it('fit their template: no error and no advice, and the server would save them', () => {
    for (const i of SAMPLE_TEST_ITEMS) {
      const board = boardOfItem(i);
      const check = checkLimits(spec, i.pillar, board, { catalog: i.catalog, body: i.body });
      expect(
        check.issues.map((x) => `${x.field}: ${x.message}`),
        i.id,
      ).toEqual([]);
      expect(rawIssues(i.body ?? {}, i.kind), i.id).toEqual([]);
      const form = snapshotToForm({ catalog: i.catalog as never, body: i.body ?? {} });
      const parsed = editorSchema(i.kind).safeParse({ ...form, template: board, recipe: null });
      expect(parsed.success ? [] : parsed.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`), i.id).toEqual(
        [],
      );
    }
  });

  it('carry the markers the app routes a card without a code by (catalog.screen), like a new panel item', () => {
    for (const i of SAMPLE_TEST_ITEMS) {
      const t = templateOf(spec, boardOfItem(i))!;
      const made = createRecipe(t);
      if (!('recipe' in made)) continue;
      expect(i.kind, i.id).toBe(made.recipe.kind);
      expect(i.catalog, i.id).toMatchObject(recipeCatalog(made.recipe, i.catalog.only === 'spicy'));
    }
  });

  it('Never have I ever has 10 statements (owner: 5 to 10)', () => {
    for (const i of SAMPLE_TEST_ITEMS.filter((x) => boardOfItem(x) === 'never-have-i-ever'))
      expect((i.body!.deck as { statements: unknown[] }).statements).toHaveLength(10);
  });
});
