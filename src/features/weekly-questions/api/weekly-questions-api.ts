import { api } from '@/lib/api';
import type { WeeklyQuestion, WeeklyQuestionInput, WeeklyQuestionList } from './types';

const BASE = 'admin/weekly-questions';
const one = (key: string) => `${BASE}/${encodeURIComponent(key)}`;

export const weeklyQuestionsApi = {
  list: () => api.get<WeeklyQuestionList>(BASE),
  create: (input: WeeklyQuestionInput) => api.post<WeeklyQuestion>(BASE, input),
  /** All or nothing: one bad line and nothing is added. */
  importMany: (questions: WeeklyQuestionInput[]) =>
    api.post<{ created: WeeklyQuestion[] }>(`${BASE}/import`, { questions }),
  /** Only a panel question that is off. */
  update: (key: string, patch: Partial<WeeklyQuestionInput>) => api.patch<WeeklyQuestion>(one(key), patch),
  publish: (key: string) => api.post<WeeklyQuestion>(`${one(key)}/publish`),
  unpublish: (key: string) => api.post<WeeklyQuestion>(`${one(key)}/unpublish`),
  /** Only a panel question that is off. */
  remove: (key: string) => api.delete<void>(one(key)),
};
