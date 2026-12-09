import { z } from 'zod';
import { optionalBool, optionalEnum, optionalString, pageSearch } from '@/lib/search';
import { REPORT_OUTCOMES } from '../api/types';

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .optional()
  .catch(undefined);

export const reportsSearchSchema = z.object({
  /** Default tab: Open (the queue, oldest first). `all` = every status, newest first. */
  status: optionalEnum(['open', 'in_review', 'actioned', 'dismissed', 'closed', 'all']),
  target: optionalEnum([
    'session_answer',
    'memory',
    'wish',
    'deal_breaker',
    'weekly_answer',
    'creation',
    'shelf_game',
    'league_result',
    'partner_profile',
    'ai_reply',
  ]),
  reason: optionalEnum(['abusive', 'sexual', 'hate', 'threat', 'self_harm', 'harmful_advice', 'spam', 'other']),
  ai: optionalBool,
  reportedUserId: optionalString,
  reporterId: optionalString,
  from: isoDate,
  to: isoDate,
  report: optionalString,
  ...pageSearch,
});
export type ReportsSearch = z.infer<typeof reportsSearchSchema>;

export const reportNoteSchema = z.object({
  text: z.string().trim().min(1, 'Write a note.').max(2000, 'At most 2000 characters.'),
});

export const moveSchema = z.object({
  outcome: z.enum(REPORT_OUTCOMES as unknown as [string, ...string[]]).optional(),
  note: z.string().trim().max(2000, 'At most 2000 characters.'),
});
export const actionSchema = moveSchema.extend({
  outcome: z.enum(REPORT_OUTCOMES as unknown as [string, ...string[]], { message: 'Choose what was done.' }),
});
