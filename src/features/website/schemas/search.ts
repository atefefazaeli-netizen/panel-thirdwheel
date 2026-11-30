import { z } from 'zod';
import { optionalEnum, pageSearch } from '@/lib/search';

export const WEBSITE_TABS = ['edit', 'preview', 'history'] as const;
export type WebsiteTab = (typeof WEBSITE_TABS)[number];

export const websiteDocumentSearchSchema = z.object({ tab: optionalEnum(WEBSITE_TABS), page: pageSearch.page });
export type WebsiteDocumentSearch = z.infer<typeof websiteDocumentSearchSchema>;
