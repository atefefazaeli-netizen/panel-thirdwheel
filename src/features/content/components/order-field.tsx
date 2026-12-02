import { useFormContext } from 'react-hook-form';
import { FormFieldNumber } from '@/components/shared';
import { CONTENT_ORDER, CONTENT_ORDER_HELP, RECIPE_ORDER_HELP, type EditorValues } from '../schemas/editor';

/** catalog.order on any item (owner, 1 Dec): optional, whole number 1 to 9999, lower first. */
export function OrderField({ recipe = false, className }: { recipe?: boolean; className?: string }) {
  const { control } = useFormContext<EditorValues>();
  return (
    <FormFieldNumber
      control={control}
      name="catalog.order"
      label="Order"
      min={CONTENT_ORDER.min}
      max={CONTENT_ORDER.max}
      step={1}
      description={recipe ? RECIPE_ORDER_HELP : CONTENT_ORDER_HELP}
      className={className}
    />
  );
}
