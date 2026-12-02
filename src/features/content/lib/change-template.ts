// Change template (REA-G03, 2 Dec): an item entered on the wrong template can move to another one
// while it has never been published. The server fixes an item's pillar and kind when it is made, so
// the switch stays within them: a game between the card, scratch, wheel, slots, timer, draw and rock
// paper scissors boards (all do-home), a quiz between the templates of its kind. The item keeps its
// id, code, title, picture and catalog; the content starts again from the new template. Moving to
// another pillar or kind needs the server (asked for: deleting a never-published item).

import type { ContentItem, ContentSnapshot } from '../api/types';
import {
  createRecipe,
  isSpicy,
  recipeCatalog,
  starterBody,
  type ContentLimitsSpec,
  type CreateRecipe,
  type TemplateLimits,
} from './limits';

/** Do items, not games or quizzes: they share do-home with the games but play another way. */
const NOT_SWITCHABLE = ['cook-together', 'outdoor'];

/** Catalog keys that say which board an item plays; the new template sets its own. */
const BOARD_MARKERS = ['screen', 'type'];

/** Body keys that belong to the item, not its template: kept across the switch. */
const KEPT_BODY = ['intro'];

/** Never approved: no live content now and no published version before. */
export const neverPublished = (item: Pick<ContentItem, 'live' | 'liveVersion' | 'retired'>) =>
  !item.live && item.liveVersion === 0 && !item.retired;

export interface TemplateSwitch {
  template: TemplateLimits;
  recipe: CreateRecipe;
}

/** The templates this item can move to: same pillar and kind, the panel knows how to start them. */
export function templateSwitches(
  spec: ContentLimitsSpec | undefined,
  item: Pick<ContentItem, 'pillar' | 'kind'>,
  current: TemplateLimits | null,
): TemplateSwitch[] {
  if (!spec || !current || NOT_SWITCHABLE.includes(current.template)) return [];
  const out: TemplateSwitch[] = [];
  for (const t of spec.templates) {
    if (t.template === current.template || NOT_SWITCHABLE.includes(t.template)) continue;
    const made = createRecipe(t);
    if (!('recipe' in made)) continue;
    if (made.recipe.pillar === item.pillar && made.recipe.kind === item.kind)
      out.push({ template: t, recipe: made.recipe });
  }
  return out;
}

/** The snapshot on the new template: catalog kept (board markers replaced), content started over. */
export function switchedSnapshot(snapshot: ContentSnapshot, to: TemplateSwitch): ContentSnapshot {
  const catalog = { ...snapshot.catalog };
  for (const k of BOARD_MARKERS) delete catalog[k];
  const body = starterBody(to.template, to.recipe);
  const old = (snapshot.body ?? {}) as Record<string, unknown>;
  for (const k of KEPT_BODY) if (old[k] !== undefined) body[k] = old[k];
  return {
    catalog: { ...catalog, ...recipeCatalog(to.recipe, isSpicy(snapshot.catalog)) },
    body,
  } as ContentSnapshot;
}
