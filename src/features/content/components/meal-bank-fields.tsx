import { useFormContext, useWatch } from 'react-hook-form';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import type { EditorValues } from '../schemas/editor';
import { AvoidChips, InterestChips } from './meal-chips';

const regions = ['europe', 'middle-east', 'south-asia', 'east-asia', 'latin-america', 'north-america', 'africa'];
const diets = ['vegetarian', 'vegan', 'gluten-free', 'dairy-free', 'halal', 'kosher', 'pescatarian'];
const asObject = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const list = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

/**
 * Metadata is draft content. Only approved live items may be used by the API.
 * `origin={false}`: the new-recipe flow asks for region, cuisine and countries with the dish itself.
 */
export function MealBankFields({ origin = true }: { origin?: boolean } = {}) {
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
  return (
    <Card>
      <CardHeader>
        <CardTitle>Meal recommendations</CardTitle>
        <CardDescription>
          Food appears in recommendations only after approval. Check every ingredient and dietary label; do not assume a
          food is allergy-safe.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <label className="flex items-center gap-3 text-sm">
          <Switch checked={meal.reviewed === true} onCheckedChange={(v) => change('reviewed', v)} /> I have reviewed the
          recipe and dietary information
        </label>
        {origin && (
          <>
            <div>
              <Label htmlFor="meal-cuisine">Cuisine</Label>
              <Input
                id="meal-cuisine"
                value={typeof meal.cuisine === 'string' ? meal.cuisine : ''}
                onChange={(e) => change('cuisine', e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="meal-region">Region</Label>
              <select
                id="meal-region"
                className="mt-1 w-full rounded-md border bg-background p-2 text-sm"
                value={typeof meal.region === 'string' ? meal.region : ''}
                onChange={(e) => change('region', e.target.value)}
              >
                <option value="">Choose a region</option>
                {regions.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label htmlFor="meal-origin">Countries or cities</Label>
              <Input
                id="meal-origin"
                defaultValue={list(meal.from).join(', ')}
                onBlur={(e) =>
                  change(
                    'from',
                    e.target.value
                      .split(',')
                      .map((x) => x.trim())
                      .filter(Boolean),
                  )
                }
                placeholder="Iran, Tehran"
              />
            </div>
          </>
        )}
        <AvoidChips value={meal.contains} onChange={change} />
        <InterestChips value={meal.tags} onChange={change} />
        <fieldset>
          <legend className="text-sm font-medium">Verified suitable for</legend>
          <div className="mt-2 flex flex-wrap gap-3">
            {diets.map((d) => (
              <label key={d} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={list(meal.fits).includes(d)}
                  onChange={(e) =>
                    change('fits', e.target.checked ? [...list(meal.fits), d] : list(meal.fits).filter((x) => x !== d))
                  }
                />
                {d}
              </label>
            ))}
          </div>
        </fieldset>
        <p className="text-xs text-muted-foreground">
          {origin ? 'Choose a region and check' : 'Check'} the recipe and all dietary information before marking it
          reviewed.
        </p>
      </CardContent>
    </Card>
  );
}
