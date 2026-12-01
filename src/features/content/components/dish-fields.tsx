import * as React from 'react';
import { useFormContext } from 'react-hook-form';
import { FormFieldNumber } from '@/components/shared';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { mealList, useMealBank } from '../hooks/use-meal-bank';
import { RECIPE_ORDER, RECIPE_ORDER_HELP, type EditorValues } from '../schemas/editor';

/**
 * Cook together, new recipe (owner, 1 Dec): where the dish is from, asked with the dish itself, and
 * its place in the content team's order. Cuisine and countries are saved in `body.mealBank` (the
 * server matches the countries to a couple's hometown and city, and works out the region from
 * them); the order in `catalog.order`. No region field (owner, 1 Dec).
 */
export function DishFields() {
  const { control } = useFormContext<EditorValues>();
  const { meal, change } = useMealBank();
  const [from, setFrom] = React.useState(mealList(meal.from).join(', '));
  const cuisine = typeof meal.cuisine === 'string' ? meal.cuisine : '';
  const req = <span className="text-destructive"> *</span>;
  return (
    <div className="flex flex-col gap-3 rounded-lg border p-3">
      <p className="text-sm font-semibold">About the dish</p>
      <div className="flex flex-col gap-1">
        <Label htmlFor="dish-cuisine">Cuisine{req}</Label>
        <Input
          id="dish-cuisine"
          value={cuisine}
          placeholder="Levantine"
          onChange={(e) => change('cuisine', e.target.value)}
        />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="dish-from">Countries or cities{req}</Label>
        <Input
          id="dish-from"
          value={from}
          placeholder="Lebanon, Beirut, Syria"
          onChange={(e) => {
            setFrom(e.target.value);
            change(
              'from',
              e.target.value
                .split(',')
                .map((x) => x.trim())
                .filter(Boolean),
            );
          }}
        />
        <p className="text-xs text-muted-foreground">
          Separate with commas. Used to suggest the dish to couples from these places. The region comes from them.
        </p>
      </div>
      <FormFieldNumber
        control={control}
        name="catalog.order"
        label="Order"
        min={RECIPE_ORDER.min}
        max={RECIPE_ORDER.max}
        step={1}
        description={RECIPE_ORDER_HELP}
      />
    </div>
  );
}
