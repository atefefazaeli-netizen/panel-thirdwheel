import { adminHandlers } from './admin';
import { aiHandlers } from './ai';
import { appConfigHandlers } from './app-config';
import { authHandlers } from './auth';
import { contentHandlers } from './content';
import { integrationsHandlers } from './integrations';
import { legacyHandlers } from './legacy';
import { reportsHandlers } from './reports';
import { safetyHandlers } from './safety';
import { staffHandlers } from './staff';
import { supportHandlers } from './support';
import { usersHandlers } from './users';
import { websiteHandlers } from './website';
import { weeklyQuestionsHandlers } from './weekly-questions';

export const handlers = [
  ...authHandlers,
  ...staffHandlers,
  ...adminHandlers,
  ...appConfigHandlers,
  ...websiteHandlers,
  ...contentHandlers,
  ...weeklyQuestionsHandlers,
  ...usersHandlers,
  ...safetyHandlers,
  ...reportsHandlers,
  ...supportHandlers,
  ...aiHandlers,
  ...integrationsHandlers,
  ...legacyHandlers,
];
