export type Difficulty = 'EASY' | 'MEDIUM' | 'HARD';
export type QuestionStatus = 'DRAFT' | 'APPROVED' | 'RETIRED';
export interface QuestionInput {
  text: string;
  options: string[];
  correct: number;
  skill: string;
  difficulty: Difficulty;
}
export interface TestQuestion extends QuestionInput {
  id: string;
  status: QuestionStatus;
  source: 'HR' | 'IMPORT' | 'AI';
  /** Whether a second AI pass, without the key, chose the same option. */
  aiAgrees: boolean | null;
  aiAnswer: number | null;
}
export interface QuestionPage {
  items: TestQuestion[];
  total: number;
  pages: number;
  counts: { skill: string; status: QuestionStatus; count: number }[];
}
export interface Generation {
  status: 'RUNNING' | 'DONE' | 'STOPPED' | 'FAILED';
  target: number;
  created: number;
  disagreed: number;
  duplicates: number;
  invalid: number;
  errorCode?: string;
}
export interface ImportReport {
  saved: number;
  rows: ({ row: number; text: string } & (
    | { question: QuestionInput; error?: undefined }
    | { error: string }
  ))[];
}
export interface JobTestConfig {
  enabled: boolean;
  questionCount: number;
  durationMinutes: number;
  openAfterDays: number;
  closeAfterDays: number;
  skills: string[];
}
export interface JobTestRow {
  id: string;
  title: string;
  status: 'OPEN' | 'CLOSED';
  suggestedSkills: string[];
  test: JobTestConfig | null;
  approved: number;
}
