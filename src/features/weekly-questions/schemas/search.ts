import { z } from 'zod';
import { optionalEnum, optionalString } from '@/lib/search';
import { QUESTION_GROUPS } from '../api/types';

export const weeklyQuestionsSearchSchema = z.object({
  q: optionalString,
  group: optionalEnum(QUESTION_GROUPS),
  show: optionalEnum(['on', 'off']),
});
