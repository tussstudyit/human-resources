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
  errorCode?: string | null;
  fallback?: string | null;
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

/** What a candidate may know about their own test. */
export interface CandidateTest {
  state: 'WAITING' | 'OPEN' | 'MISSED' | 'IN_PROGRESS' | 'SUBMITTED';
  opensAt: string;
  closesAt: string;
  opensInMs: number;
  durationMinutes: number;
  questionCount: number;
  cameraRequired: boolean;
  supportRequested: boolean;
  submittedAt: string | null;
  timedOut: boolean;
  remainingMs: number | null;
}
export interface StartedTest {
  session: string;
  test: CandidateTest;
  questions: {
    position: number;
    text: string;
    options: string[];
    choice: number | null;
  }[];
}

export type SignType =
  | 'TAB_HIDDEN'
  | 'FOCUS_LOST'
  | 'FULLSCREEN_EXIT'
  | 'COPY'
  | 'PASTE'
  | 'CONTEXT_MENU'
  | 'PRINT'
  | 'SECOND_SCREEN'
  | 'FACE_ABSENT'
  | 'MULTIPLE_FACES'
  | 'CAMERA_OFF'
  | 'CAMERA_COVERED';
export interface MonitoringEvent {
  id: string;
  type: SignType | 'SIGNAL_LOST';
  at: string;
  /** Null for something without a length, or that never ended. */
  durationMs: number | null;
}

/** A mail to the candidate about this test. */
export interface TestNotice {
  id: string;
  kind: 'SCHEDULED' | 'OPENED' | 'CLOSING';
  status:
    | 'WAITING'
    | 'REQUESTED'
    | 'PROCESSING'
    | 'SENT'
    | 'FAILED'
    | 'UNKNOWN'
    | 'CANCELLED';
  detail: string;
  sentAt: string | null;
}
export interface AttemptChange {
  id: string;
  action:
    | 'OPEN_NOW'
    | 'EXTEND'
    | 'ADD_TIME'
    | 'WAIVE_CAMERA'
    | 'INVITE'
    | 'RETAKE';
  reason: string;
  detail: { minutes?: number; from?: string; to?: string } | null;
  actor: string;
  createdAt: string;
}
export interface Attempt {
  id: string;
  number: number;
  status: 'SCHEDULED' | 'IN_PROGRESS' | 'SUBMITTED';
  missed: boolean;
  opensAt: string;
  closesAt: string;
  durationMinutes: number;
  questionCount: number;
  cameraRequired: boolean;
  startedAt: string | null;
  expiresAt: string | null;
  submittedAt: string | null;
  submitReason: 'CANDIDATE' | 'TIMEOUT' | null;
  paper:
    | {
        id: string;
        text: string;
        options: string[];
        correct: number;
        skill: string;
        difficulty: Difficulty;
      }[]
    | null;
  score: number | null;
  sessions: number;
  supportNote: string | null;
  supportAt: string | null;
  answers: { position: number; choice: number | null; firstAt: string }[];
  events: MonitoringEvent[];
  photos: { id: string; reason: string; at: string }[];
  photosRemovedAt: string | null;
  notices: TestNotice[];
  monitoring: {
    level: 'CLEAR' | 'REVIEW' | 'CLOSE_REVIEW';
    reasons: { level: 'REVIEW' | 'CLOSE_REVIEW'; text: string }[];
  } | null;
  changes: AttemptChange[];
}
export interface AttemptList {
  testEnabled: boolean;
  attempts: Attempt[];
}
