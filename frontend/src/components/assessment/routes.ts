export const EXAM_ROOT = '/recruitment/bai-thi';
export type ExamTab = 'todo' | 'jobs' | 'questions' | 'results';
export const examPaths: Record<ExamTab, string> = {
  todo: EXAM_ROOT,
  jobs: EXAM_ROOT + '/de-thi',
  questions: EXAM_ROOT + '/thu-vien',
  results: EXAM_ROOT + '/ket-qua',
};
export const isExamPath = (path: string | null) =>
  path === EXAM_ROOT || !!path?.startsWith(EXAM_ROOT + '/');
export const tabOf = (path: string | null): ExamTab =>
  (Object.keys(examPaths) as ExamTab[]).find((t) => examPaths[t] === path) ??
  'todo';
/** Next keeps usePathname in step with this, without loading the page again. */
export const goTo = (url: string) => window.history.pushState(null, '', url);
