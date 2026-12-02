// What a couple can enter in the app, so a recipe connects to it. Interests are not listed here:
// the panel reads them from the server (GET admin/content/interests, owner 2 Dec: one list, no copy).
// Things to avoid: the server's food keys (explore/domain/cooking.ts AVOID_WORDS), read from the
// app's Things to avoid chips (Alcohol, Spicy food) and what couples type there ("No nuts", "Vegan").

export interface AvoidOption {
  /** Saved in body.mealBank.contains: the server's key. */
  key: string;
  label: string;
  /** app = a Things to avoid chip in the app; typed = couples type it (allergies, diets). */
  from: 'app' | 'typed';
}

export const AVOID_OPTIONS: AvoidOption[] = [
  { key: 'alcohol', label: 'Alcohol', from: 'app' },
  { key: 'spicy', label: 'Spicy food', from: 'app' },
  { key: 'nuts', label: 'Nuts', from: 'typed' },
  { key: 'egg', label: 'Egg', from: 'typed' },
  { key: 'dairy', label: 'Dairy', from: 'typed' },
  { key: 'gluten', label: 'Gluten', from: 'typed' },
  { key: 'fish', label: 'Fish and seafood', from: 'typed' },
  { key: 'meat', label: 'Meat', from: 'typed' },
  { key: 'pork', label: 'Pork', from: 'typed' },
  { key: 'soy', label: 'Soy', from: 'typed' },
  { key: 'sesame', label: 'Sesame', from: 'typed' },
  { key: 'mushroom', label: 'Mushroom', from: 'typed' },
];

export const tagOf = (interest: string) => interest.trim().toLowerCase();

/** Toggles `value` in a list. */
export const toggle = (list: readonly string[], value: string) =>
  list.includes(value) ? list.filter((x) => x !== value) : [...list, value];

/** Saved values the chips don't offer (older entries): shown so nothing is lost. */
export const extras = (saved: readonly string[], offered: readonly string[]) =>
  saved.filter((x) => !offered.includes(x));
