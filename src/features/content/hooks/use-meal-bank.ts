import { useFormContext, useWatch } from 'react-hook-form';
import type { EditorValues } from '../schemas/editor';

const asObject = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
export const mealList = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];

/** A recipe's meal bank entry (`body.mealBank`) and a setter that keeps its lists present. */
export function useMealBank() {
  const { control, getValues, setValue } = useFormContext<EditorValues>();
  const raw = useWatch({ control, name: 'raw' });
  const meal = asObject(raw?.mealBank);
  const change = (key: string, value: unknown) => {
    const current = getValues('raw');
    setValue(
      'raw',
      {
        ...current,
        mealBank: { fits: [], contains: [], from: [], tags: [], ...asObject(current.mealBank), [key]: value },
      },
      { shouldDirty: true },
    );
  };
  return { meal, change };
}

/**
 * What a new recipe still needs about the dish before it can be saved (owner, 1 Dec). No region:
 * the server works it out from the countries or cities (requested from the app/server chat, 1 Dec).
 */
export function dishProblems(mealBank: unknown): string[] {
  const m = asObject(mealBank);
  return [
    ...(typeof m.cuisine === 'string' && m.cuisine.trim() ? [] : ['Cuisine: write one, for example Levantine.']),
    ...(mealList(m.from).length ? [] : ['Countries or cities: add at least one.']),
  ];
}
