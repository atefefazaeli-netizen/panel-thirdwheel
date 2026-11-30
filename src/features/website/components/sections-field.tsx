import { ArrowDownIcon, ArrowUpIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import { useFieldArray, type Control } from 'react-hook-form';
import { FormFieldText, FormFieldTextarea } from '@/components/shared';
import { Button } from '@/components/ui/button';
import type { WebsiteLimits } from '../api/types';
import type { TextPageValues } from '../schemas/content';

export function FormatHelp() {
  return (
    <details className="rounded-md border bg-muted/40 px-3 py-2 text-sm">
      <summary className="cursor-pointer font-medium">How to format section text</summary>
      <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-muted-foreground">
        <li>Leave an empty line between paragraphs.</li>
        <li>
          A list: start each line with <code>- </code>
        </li>
        <li>
          A table: start each line with <code>|</code> and separate cells with <code>|</code>. The first row is the
          header.
        </li>
        <li>
          Bold: <code>**text**</code>. A link: <code>[text](/privacy)</code> or <code>[text](https://…)</code>
        </li>
        <li>
          Values from Site settings: <code>{'{{supportEmail}}'}</code>, <code>{'{{privacyEmail}}'}</code>,{' '}
          <code>{'{{companyName}}'}</code>, <code>{'{{companyAddress}}'}</code>
        </li>
        <li>
          Text that is not decided yet: <code>[[TBD: what is missing]]</code>. It shows highlighted on the page.
        </li>
        <li>HTML is not accepted.</li>
      </ul>
    </details>
  );
}

/** The numbered sections of a text page: add, remove, reorder. Numbers follow the order. */
export function SectionsField({
  control,
  limits,
  disabled,
}: {
  control: Control<TextPageValues>;
  limits: WebsiteLimits;
  disabled?: boolean;
}) {
  const { fields, append, remove, move } = useFieldArray({ control, name: 'sections' });
  return (
    <div className="flex flex-col gap-4">
      <FormatHelp />
      <ol className="flex flex-col gap-4">
        {fields.map((f, i) => (
          <li key={f.id} className="flex flex-col gap-3 rounded-lg border p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold">Section {i + 1}</span>
              <div className="flex gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={disabled || i === 0}
                  aria-label={`Move section ${i + 1} up`}
                  onClick={() => move(i, i - 1)}
                >
                  <ArrowUpIcon />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={disabled || i === fields.length - 1}
                  aria-label={`Move section ${i + 1} down`}
                  onClick={() => move(i, i + 1)}
                >
                  <ArrowDownIcon />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={disabled || fields.length === 1}
                  aria-label={`Remove section ${i + 1}`}
                  onClick={() => remove(i)}
                >
                  <Trash2Icon />
                </Button>
              </div>
            </div>
            <FormFieldText control={control} name={`sections.${i}.heading`} label="Heading" maxLength={120} />
            <FormFieldTextarea
              control={control}
              name={`sections.${i}.body`}
              label="Text"
              rows={6}
              maxLength={limits.sectionBodyMax}
            />
          </li>
        ))}
      </ol>
      {fields.length < limits.sectionsMax && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start"
          disabled={disabled}
          onClick={() => append({ heading: '', body: '' })}
        >
          <PlusIcon /> Add a section
        </Button>
      )}
    </div>
  );
}
