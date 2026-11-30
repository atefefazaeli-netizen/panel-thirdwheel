import { PlusIcon, Trash2Icon } from 'lucide-react';
import { useFieldArray, useWatch, type Control, type FieldValues } from 'react-hook-form';
import { FormFieldSwitch, FormFieldText, FormFieldTextarea } from '@/components/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { WebsiteKey, WebsiteLimits } from '../api/types';
import type { HomeValues, SeoValues, SettingsValues, TextPageValues } from '../schemas/content';
import { SectionsField } from './sections-field';
import { ShareImageField } from './share-image-field';
import { StringListField } from './string-list-field';

interface FieldsProps<T extends FieldValues> {
  control: Control<T>;
  limits: WebsiteLimits;
  disabled: boolean;
}

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">{children}</CardContent>
    </Card>
  );
}

/** Title, description and share image: what search engines and link previews show for the page. */
function SeoFields({ control, limits, disabled }: FieldsProps<{ seo: SeoValues }>) {
  return (
    <Section
      title="Search and sharing"
      description="What search engines and link previews show for this page. Good titles and descriptions help people find the page; they do not guarantee a ranking."
    >
      <FormFieldText
        control={control}
        name="seo.title"
        label="Page title"
        maxLength={limits.seoTitleMax}
        description="Shown in the browser tab and as the headline in search results."
        disabled={disabled}
      />
      <FormFieldTextarea
        control={control}
        name="seo.description"
        label="Description"
        rows={2}
        maxLength={limits.seoDescriptionMax}
        description="One or two sentences under the title in search results."
        disabled={disabled}
      />
      <ShareImageField control={control} name="seo.ogImage" limits={limits} disabled={disabled} />
    </Section>
  );
}

function HeadlineFields({
  control,
  base,
  title,
  description,
  lead,
  disabled,
}: {
  control: Control<HomeValues>;
  base: 'hero' | 'day' | 'ear' | 'ideas' | 'quiz' | 'game' | 'us';
  title: string;
  description?: string;
  /** Whether this block has a short line under the headline. */
  lead?: boolean;
  disabled: boolean;
}) {
  return (
    <Section title={title} description={description}>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormFieldText
          control={control}
          name={`${base}.headline`}
          label="Headline"
          maxLength={80}
          disabled={disabled}
        />
        <FormFieldText
          control={control}
          name={`${base}.accent`}
          label="Headline, red italic part"
          maxLength={80}
          disabled={disabled}
        />
      </div>
      {base === 'hero' ? (
        <FormFieldText
          control={control}
          name="hero.subline"
          label="Line under the headline"
          maxLength={160}
          disabled={disabled}
        />
      ) : lead ? (
        <FormFieldText
          control={control}
          name={`${base}.lead`}
          label="Line under the headline (optional)"
          maxLength={160}
          disabled={disabled}
        />
      ) : null}
    </Section>
  );
}

function HomeFields({ control, limits, disabled }: FieldsProps<HomeValues>) {
  return (
    <>
      <HeadlineFields control={control} base="hero" title="Top of the page" disabled={disabled} />
      <Section
        title="The four steps"
        description="Four headlines that swap as people scroll. The notes around them are part of the design."
      >
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="grid gap-4 sm:grid-cols-2">
            <FormFieldText
              control={control}
              name={`steps.${i}.headline`}
              label={`Step ${i + 1} headline`}
              maxLength={80}
              disabled={disabled}
            />
            <FormFieldText
              control={control}
              name={`steps.${i}.accent`}
              label={`Step ${i + 1}, red italic part`}
              maxLength={80}
              disabled={disabled}
            />
          </div>
        ))}
      </Section>
      <HeadlineFields control={control} base="day" title="“Made for you two”" lead disabled={disabled} />
      <HeadlineFields control={control} base="ear" title="Third Ear" lead disabled={disabled} />
      <HeadlineFields control={control} base="ideas" title="Date ideas" lead disabled={disabled} />
      <HeadlineFields control={control} base="quiz" title="Quizzes" lead disabled={disabled} />
      <HeadlineFields control={control} base="game" title="Game night" lead disabled={disabled} />
      <HeadlineFields control={control} base="us" title="Your plant" lead disabled={disabled} />
      <Section title="Last section" description="The red section above the footer.">
        <FormFieldText control={control} name="end.headline" label="Headline" maxLength={80} disabled={disabled} />
        <StringListField
          control={control}
          name="end.chips"
          label="Chips"
          itemLabel="Chip"
          description="Short facts such as the price. Only state what is true today."
          max={4}
          maxLength={60}
          disabled={disabled}
        />
        <StringListField
          control={control}
          name="end.notes"
          label="Small lines under the store buttons"
          itemLabel="Line"
          max={3}
          maxLength={120}
          disabled={disabled}
        />
      </Section>
      <Section title="Footer">
        <FormFieldText
          control={control}
          name="footerTagline"
          label="Line after the company name (optional)"
          maxLength={120}
          disabled={disabled}
        />
      </Section>
      <SeoFields control={control as unknown as Control<{ seo: SeoValues }>} limits={limits} disabled={disabled} />
    </>
  );
}

function SettingsFields({ control, disabled }: FieldsProps<SettingsValues>) {
  const links = useFieldArray({ control, name: 'socialLinks' });
  return (
    <>
      <Section
        title="Store links"
        description="While a link is empty its button says “Coming soon”. Add a link only once the listing is live."
      >
        <FormFieldText
          control={control}
          name="appStoreUrl"
          label="App Store link"
          type="url"
          placeholder="https://apps.apple.com/app/…"
          disabled={disabled}
        />
        <FormFieldText
          control={control}
          name="playStoreUrl"
          label="Google Play link"
          type="url"
          placeholder="https://play.google.com/store/apps/details?id=…"
          disabled={disabled}
        />
      </Section>
      <Section
        title="Contact and company"
        description="Used wherever a page mentions them, including the Terms and the Privacy Policy. Empty values show as highlighted placeholders."
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <FormFieldText control={control} name="supportEmail" label="Support email" type="email" disabled={disabled} />
          <FormFieldText control={control} name="privacyEmail" label="Privacy email" type="email" disabled={disabled} />
        </div>
        <FormFieldText
          control={control}
          name="companyName"
          label="Company legal name"
          maxLength={120}
          disabled={disabled}
        />
        <FormFieldText
          control={control}
          name="companyAddress"
          label="Registered address"
          maxLength={300}
          disabled={disabled}
        />
      </Section>
      <Section title="Social links" description="Shown in the footer. Up to 6.">
        {links.fields.map((f, i) => (
          <div key={f.id} className="grid items-start gap-3 sm:grid-cols-[12rem_minmax(0,1fr)_auto]">
            <FormFieldText
              control={control}
              name={`socialLinks.${i}.label`}
              label="Name"
              maxLength={30}
              disabled={disabled}
            />
            <FormFieldText
              control={control}
              name={`socialLinks.${i}.url`}
              label="Link"
              type="url"
              disabled={disabled}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="sm:mt-6"
              disabled={disabled}
              aria-label={`Remove social link ${i + 1}`}
              onClick={() => links.remove(i)}
            >
              <Trash2Icon />
            </Button>
          </div>
        ))}
        {links.fields.length < 6 && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="self-start"
            disabled={disabled}
            onClick={() => links.append({ label: '', url: '' })}
          >
            <PlusIcon /> Add a link
          </Button>
        )}
      </Section>
    </>
  );
}

function TextPageFields({ control, limits, disabled }: FieldsProps<TextPageValues>) {
  const showDate = useWatch({ control, name: 'showLastUpdated' });
  return (
    <>
      <Section title="Page">
        <FormFieldText control={control} name="title" label="Title" maxLength={80} disabled={disabled} />
        <FormFieldTextarea
          control={control}
          name="intro"
          label="Intro (optional)"
          rows={2}
          maxLength={400}
          disabled={disabled}
        />
        <FormFieldSwitch
          control={control}
          name="showLastUpdated"
          label="Show a “Last updated” line"
          disabled={disabled}
        />
        {showDate && (
          <FormFieldText
            control={control}
            name="lastUpdated"
            label="Last updated"
            type="date"
            description="Leave empty until the date is decided: the page then shows a highlighted placeholder."
            className="max-w-56"
            disabled={disabled}
          />
        )}
      </Section>
      <Section
        title="Sections"
        description="Each section opens and closes on the page. They are numbered in this order."
      >
        <fieldset disabled={disabled} className="contents">
          <SectionsField control={control} limits={limits} disabled={disabled} />
        </fieldset>
      </Section>
      <SeoFields control={control as unknown as Control<{ seo: SeoValues }>} limits={limits} disabled={disabled} />
    </>
  );
}

/** The form fields of one website document. */
export function DocumentFields({
  docKey,
  control,
  limits,
  disabled,
}: {
  docKey: WebsiteKey;
  control: Control<FieldValues>;
  limits: WebsiteLimits;
  disabled: boolean;
}) {
  if (docKey === 'settings')
    return (
      <SettingsFields control={control as unknown as Control<SettingsValues>} limits={limits} disabled={disabled} />
    );
  if (docKey === 'home')
    return <HomeFields control={control as unknown as Control<HomeValues>} limits={limits} disabled={disabled} />;
  return <TextPageFields control={control as unknown as Control<TextPageValues>} limits={limits} disabled={disabled} />;
}
