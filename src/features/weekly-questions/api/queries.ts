import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { WeeklyQuestionInput } from './types';
import { weeklyQuestionsApi } from './weekly-questions-api';

export const weeklyKeys = { all: ['weekly-questions'] as const };

export const useWeeklyQuestions = () => useQuery({ queryKey: weeklyKeys.all, queryFn: weeklyQuestionsApi.list });

/** Every write reloads the list, also after a refusal: it usually means someone else changed the question. */
function useWrite<V, R>(fn: (v: V) => Promise<R>, opts: { silent?: boolean } = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    meta: { silent: opts.silent ?? false },
    onSettled: () => qc.invalidateQueries({ queryKey: weeklyKeys.all }),
  });
}

export const useAddQuestion = () => useWrite((v: WeeklyQuestionInput) => weeklyQuestionsApi.create(v));
/** The dialog shows its own error (with the lines the server refused). */
export const useImportQuestions = () =>
  useWrite((v: WeeklyQuestionInput[]) => weeklyQuestionsApi.importMany(v), { silent: true });
export const useEditQuestion = () =>
  useWrite((v: { key: string; patch: Partial<WeeklyQuestionInput> }) => weeklyQuestionsApi.update(v.key, v.patch));
export const useSwitchQuestion = () =>
  useWrite((v: { key: string; on: boolean }) =>
    v.on ? weeklyQuestionsApi.publish(v.key) : weeklyQuestionsApi.unpublish(v.key),
  );
export const useDeleteQuestion = () => useWrite((key: string) => weeklyQuestionsApi.remove(key));
