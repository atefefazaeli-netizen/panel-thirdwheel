import type { WebsiteKey } from '../api/types';

/** Top-level field names (what the server lists in `changed`) in words. */
const FIELD_LABELS: Record<string, string> = {
  seo: 'Search and sharing',
  hero: 'Top of the page',
  steps: 'The four steps',
  day: '“Made for you two”',
  ear: 'Third Ear',
  ideas: 'Date ideas',
  quiz: 'Quizzes',
  game: 'Game night',
  us: 'Your plant',
  end: 'Last section',
  footerTagline: 'Footer line',
  title: 'Page title',
  intro: 'Intro',
  showLastUpdated: '“Last updated” line',
  lastUpdated: '“Last updated” date',
  sections: 'Sections',
  appStoreUrl: 'App Store link',
  playStoreUrl: 'Google Play link',
  supportEmail: 'Support email',
  privacyEmail: 'Privacy email',
  companyName: 'Company name',
  companyAddress: 'Company address',
  socialLinks: 'Social links',
};

export const fieldLabel = (field: string) => FIELD_LABELS[field] ?? field;

export const DOCUMENT_HINTS: Record<WebsiteKey, string> = {
  settings: 'Store links, contact emails, company details and social links. Used on every page.',
  home: 'Headlines and short lines on the home page, the price chips and how the page looks when shared.',
  terms: 'The Terms of Use page.',
  privacy: 'The Privacy Policy page.',
  cookies: 'The Cookie Policy page.',
  crisis: 'Emergency numbers and helplines.',
  support: 'Contact details and questions people ask.',
  'delete-account': 'How to delete an account. App stores link to this page.',
};

/** The preview shows a page; Settings are previewed on the home page. */
export const previewViewOf = (key: WebsiteKey) => (key === 'settings' ? 'home' : key);
