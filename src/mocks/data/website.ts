// Website content for the mock API (WEBSITE_API.md): the launch content in short form, no drafts
// and nothing published yet, like a server before the Owner's first edit.
import type { WebsiteContent, WebsiteKey, WebsiteLimits, WebsiteVersion } from '@/features/website/api/types';

export interface MockWebsiteDoc {
  draft: WebsiteContent | null;
  rev: number;
  updatedAt: string | null;
  updatedByName: string | null;
}

export interface WebsiteState {
  docs: Partial<Record<WebsiteKey, MockWebsiteDoc>>;
  versions: WebsiteVersion[];
  /** Uploaded images by file name; `published` while a published document uses them. */
  media: Map<string, { bytes: Uint8Array; contentType: string; published: boolean }>;
  siteUrl: string;
  refreshConfigured: boolean;
  /** Test hook: what the next refresh call answers. */
  refreshOk: boolean;
}

export const MOCK_WEBSITE_LIMITS: WebsiteLimits = {
  noteMax: 300,
  seoTitleMax: 70,
  seoDescriptionMax: 200,
  sectionBodyMax: 8000,
  sectionsMax: 60,
  imageMaxBytes: 5 * 1024 * 1024,
  imageTypes: ['image/png', 'image/jpeg', 'image/webp'],
  imageMinWidth: 600,
  imageMinHeight: 315,
};

export const WEBSITE_LABELS: Record<WebsiteKey, string> = {
  settings: 'Site settings',
  home: 'Home page',
  terms: 'Terms of Use',
  privacy: 'Privacy Policy',
  cookies: 'Cookie Policy',
  crisis: 'Crisis helplines',
  support: 'Support',
  'delete-account': 'Delete your account',
};

const seo = (title: string, description: string) => ({ title, description, ogImage: '' });
const page = (title: string, intro: string, showLastUpdated: boolean, sections: [string, string][]) => ({
  seo: seo(`${title} · ThirdWheel`, intro),
  title,
  intro,
  showLastUpdated,
  lastUpdated: '',
  sections: sections.map(([heading, body]) => ({ heading, body })),
});

export function websiteDefaults(): Record<WebsiteKey, WebsiteContent> {
  return {
    settings: {
      appStoreUrl: '',
      playStoreUrl: '',
      supportEmail: '',
      privacyEmail: '',
      companyName: '',
      companyAddress: '',
      socialLinks: [],
    },
    home: {
      seo: seo('Thirdwheel: the couples app', 'Quizzes, games and date ideas picked for the two of you.'),
      hero: { headline: 'The third wheel every couple', accent: 'actually wants.', subline: 'You two will love it.' },
      steps: [
        { headline: 'A companion that', accent: 'understands you first.' },
        { headline: 'Then helps you', accent: 'know each other.' },
        { headline: 'Gives you a space', accent: 'just for two.' },
        { headline: 'And a coach for', accent: 'the hard talks.' },
      ],
      day: { headline: 'It’s made for', accent: 'you two.', lead: 'You each get your own space, plus one you share.' },
      ear: { headline: 'Finally, someone who', accent: 'gets you both.', lead: 'It helps you say it kindly.' },
      ideas: { headline: 'No more', accent: '“what should we do?”', lead: 'You just say yes.' },
      quiz: { headline: 'Their answers', accent: 'will surprise you.', lead: '' },
      game: { headline: 'Your new favourite', accent: 'game night.', lead: '' },
      us: { headline: 'Every little thing', accent: 'counts.', lead: 'Ours never stops.' },
      end: { headline: 'Keep choosing each other.', chips: ['Free to start'], notes: ['For couples 18 and over'] },
      footerTagline: 'The couples app for quizzes, games and date ideas.',
    },
    terms: page('Terms of Use', 'Please read these terms carefully.', true, [
      ['Agreement', 'These Terms are a contract between you and {{companyName}}.'],
      ['Governing law', 'These Terms are governed by [[TBD: Governing law and courts]].'],
    ]),
    privacy: page('Privacy Policy', 'What we collect and why.', true, [
      ['Who we are', '{{companyName}} is responsible for your data. Questions: {{privacyEmail}}.'],
    ]),
    cookies: page('Cookie Policy', 'How the site uses cookies.', true, [['What cookies are', 'Small files.']]),
    crisis: page('Crisis helplines', 'ThirdWheel isn’t built for emergencies.', false, [
      ['If you are in danger', '- United States and Canada: 911\n- United Kingdom: 999 or 112'],
    ]),
    support: page('Support', 'Find answers or get in touch.', false, [
      ['Contact us', 'By email: {{supportEmail}}.'],
      ['Is Thirdwheel free?', 'Yes, to start.'],
    ]),
    'delete-account': page('Delete your account', 'You can delete your account at any time.', false, [
      ['In the app', 'Open Settings › Delete account.'],
    ]),
  };
}

export function seedWebsite(): WebsiteState {
  return {
    docs: {},
    versions: [],
    media: new Map(),
    siteUrl: 'https://site.example.test',
    refreshConfigured: true,
    refreshOk: true,
  };
}
