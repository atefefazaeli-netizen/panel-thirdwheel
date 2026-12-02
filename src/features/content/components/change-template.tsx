import * as React from 'react';
import { ConfirmDialog } from '@/components/shared';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import type { TemplateLimits } from '../lib/limits';
import type { TemplateSwitch } from '../lib/change-template';

/**
 * "Change template" on a never-published item (REA-G03, 2 Dec). The content starts again on the new
 * template; the title, picture, description and catalog stay. Saves a draft at once.
 */
export function ChangeTemplate({
  current,
  options,
  disabledReason,
  onChange,
}: {
  current: TemplateLimits;
  options: readonly TemplateSwitch[];
  /** Why it can't run now (unsaved edits, someone else's change, a write running). */
  disabledReason: string | null;
  onChange: (to: TemplateSwitch) => Promise<void>;
}) {
  const [open, setOpen] = React.useState(false);
  const [picked, setPicked] = React.useState('');
  const to = options.find((o) => o.template.template === picked) ?? null;

  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border px-3 py-2 text-sm">
      <span>
        Template: <span className="font-medium">{current.name}</span>
      </span>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={!!disabledReason}
        onClick={() => {
          setPicked('');
          setOpen(true);
        }}
      >
        Change template
      </Button>
      <span className="text-muted-foreground">
        {disabledReason ?? 'Never published, so it can still move to another template.'}
      </span>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Change template"
        description="The content starts again on the new template. The title, picture, description and the rest of the Catalog tab stay. This saves a draft now."
        confirmLabel={to ? `Change to ${to.template.name}` : 'Change template'}
        confirmDisabled={!to}
        destructive
        onConfirm={() => (to ? onChange(to) : Promise.resolve())}
      >
        <div className="flex flex-col gap-2">
          <Label htmlFor="change-template-to">New template</Label>
          <NativeSelect
            id="change-template-to"
            value={picked}
            onChange={(e) => setPicked(e.target.value)}
            className="w-full"
          >
            <NativeSelectOption value="">Choose a template</NativeSelectOption>
            {options.map((o) => (
              <NativeSelectOption key={o.template.template} value={o.template.template}>
                {o.template.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <p className="text-xs text-muted-foreground">
            Only templates of the same kind are listed. To move to another kind (a quiz to a game), make a new item.
          </p>
        </div>
      </ConfirmDialog>
    </div>
  );
}
