// Form rules for website documents: the same limits as the backend's validateWebsiteContent
// (WEBSITE_API.md §4), with messages for the person typing. The server checks again.
import { z } from 'zod';
import type { WebsiteKey } from '../api/types';

const MARKUP = /<\/?[a-z!][^>]*>/i;
const plain = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `At most ${max} characters.`)
    .refine((v) => !MARKUP.test(v), 'Plain text only: HTML tags are not shown on the website.');
const line = plain;
const requiredLine = (max: number) => plain(max).min(1, 'Required.');

export function isHttpsUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && !u.username && !u.password;
  } catch {
    return false;
  }
}
const httpsOrEmpty = z
  .string()
  .trim()
  .max(500, 'At most 500 characters.')
  .refine((v) => v === '' || isHttpsUrl(v), 'Must start with https://');
const emailOrEmpty = z
  .string()
  .trim()
  .max(200, 'At most 200 characters.')
  .refine((v) => v === '' || z.email().safeParse(v).success, 'Must be an email address.');

export const seoSchema = z.object({
  title: requiredLine(70),
  description: requiredLine(200),
  /** '' = the site's default share image, a site path, or an uploaded image's address. The server decides. */
  ogImage: z.string().trim().max(500),
});

export const settingsSchema = z.object({
  appStoreUrl: httpsOrEmpty,
  playStoreUrl: httpsOrEmpty,
  supportEmail: emailOrEmpty,
  privacyEmail: emailOrEmpty,
  companyName: line(120),
  companyAddress: line(300),
  socialLinks: z
    .array(z.object({ label: requiredLine(30), url: httpsOrEmpty.refine((v) => v !== '', 'Required.') }))
    .max(6, 'At most 6 links.'),
});

const headline = z.object({ headline: requiredLine(80), accent: line(80) });
const chapter = headline.extend({ lead: line(160) });

export const homeSchema = z.object({
  seo: seoSchema,
  hero: headline.extend({ subline: requiredLine(160) }),
  steps: z.array(headline).length(4),
  day: chapter,
  ear: chapter,
  ideas: chapter,
  quiz: chapter,
  game: chapter,
  us: chapter,
  end: z.object({
    headline: requiredLine(80),
    chips: z.array(requiredLine(60)).max(4, 'At most 4.'),
    notes: z.array(requiredLine(120)).max(3, 'At most 3.'),
  }),
  footerTagline: line(120),
});

export const textPageSchema = z.object({
  seo: seoSchema,
  title: requiredLine(80),
  intro: line(400),
  showLastUpdated: z.boolean(),
  lastUpdated: z.string().refine((v) => v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v), 'Choose a date.'),
  sections: z
    .array(z.object({ heading: requiredLine(120), body: plain(8000).min(1, 'Required.') }))
    .min(1, 'A page needs at least one section.')
    .max(60, 'At most 60 sections.'),
});

export type SettingsValues = z.infer<typeof settingsSchema>;
export type HomeValues = z.infer<typeof homeSchema>;
export type TextPageValues = z.infer<typeof textPageSchema>;
export type SeoValues = z.infer<typeof seoSchema>;

export const schemaFor = (key: WebsiteKey) =>
  key === 'settings' ? settingsSchema : key === 'home' ? homeSchema : textPageSchema;

export const publishSchema = z.object({ note: z.string().trim().max(300, 'At most 300 characters.') });
export type PublishValues = z.infer<typeof publishSchema>;
