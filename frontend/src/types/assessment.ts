export type Difficulty = 'EASY' | 'MEDIUM' | 'HARD';
export type QuestionStatus = 'DRAFT' | 'APPROVED' | 'RETIRED';
export interface QuestionInput {
  text: string;
  options: string[];
  correct: number;
  skill: string;
  difficulty: Difficulty;
  explanation?: string | null;
}
export interface TestQuestion extends QuestionInput {
  id: string;
  updatedAt: string;
  status: QuestionStatus;
  source: 'HR' | 'IMPORT' | 'AI';
  /** Whether a second AI pass, without the key, chose the same option. */
  aiAgrees: boolean | null;
  aiAnswer: number | null;
  /** In submitted tests, with the present text. */
  used: number;
  correctRate: number | null;
  flag: 'TOO_EASY' | 'CHECK_KEY' | null;
}
export interface QuestionPage {
  items: TestQuestion[];
  total: number;
  pages: number;
  counts: {
    skill: string;
    status: QuestionStatus;
    difficulty: Difficulty;
    count: number;
  }[];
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
    { question: QuestionInput; error?: undefined } | { error: string }
  ))[];
}
export interface JobTestConfig {
  enabled: boolean;
  questionCount: number;
  durationMinutes: number;
  openAfterDays: number;
  closeAfterDays: number;
  /** Share of right answers needed to pass. */
  passPercent: number;
  skills: string[];
  /** Null for a test set up before the table of skills existed. */
  blueprint?: BlueprintRow[] | null;
}
export type Stock = Record<Difficulty, number>;
export type BlueprintRow = { skill: string; required: boolean } & Stock;
export type JobLevel =
  'INTERN' | 'FRESHER' | 'JUNIOR' | 'MIDDLE' | 'SENIOR' | 'LEAD';
export interface JobAnalysis {
  method: 'AI' | 'RULES';
  errorCode: string | null;
  level: JobLevel;
  skills: {
    skill: string;
    required: boolean;
    quote: string;
    foundBy: 'AI' | 'RULES';
    oneOf?: string[];
  }[];
  dropped: { text: string; reason: 'SOFT' | 'NO_EVIDENCE' | 'INSTRUCTION' }[];
  /** The post was edited after it was read. */
  outdated: boolean;
}
export interface JobTestRow {
  id: string;
  title: string;
  status: 'OPEN' | 'CLOSED';
  suggestedSkills: string[];
  analysis: JobAnalysis | null;
  test: (JobTestConfig & { outdated: boolean }) | null;
  approved: number;
  state: 'NONE' | 'SHORT' | 'READY' | 'ACTIVE';
  missing: number;
  gaps: { skill: string; difficulty: Difficulty; count: number }[];
}

export interface ExamOverview {
  steps: Record<
    'applied' | 'invited' | 'submitted' | 'passed' | 'interview',
    number
  >;
  todo: Record<
    'review' | 'interview' | 'confirm' | 'shortJobs' | 'drafts',
    number
  >;
  tabs: Record<'todo' | 'jobs' | 'questions' | 'results', number>;
}
export type ResultGroup =
  'REVIEW' | 'PASSED' | 'FAILED' | 'UNFINISHED' | 'INTERVIEW';
export type ResultTodo = 'REVIEW' | 'INTERVIEW' | 'CONFIRM';
export type Decision = 'ACCEPTED' | 'NOT_PASSED' | 'INVITE_ANYWAY';
export interface ExamResult {
  candidateId: string;
  name: string;
  email: string;
  jobId: string;
  jobTitle: string;
  cvScore: number | null;
  attemptId: string | null;
  number: number | null;
  state:
    'AWAITING_CV' | 'WAITING' | 'OPEN' | 'MISSED' | 'IN_PROGRESS' | 'SUBMITTED';
  opensAt: string | null;
  closesAt: string | null;
  submittedAt: string | null;
  score: number | null;
  questionCount: number | null;
  needed: number | null;
  passPercent: number | null;
  passed: boolean;
  monitoring: Attempt['monitoring'];
  skillScores: { skill: string; correct: number; total: number }[];
  supportAt: string | null;
  notice: Pick<TestNotice, 'kind' | 'status' | 'detail' | 'sentAt'> | null;
  decision: Decision | null;
  closed: 'REJECTED' | 'TALENT_POOL' | null;
  /** Closed by the system because the test was not taken in time. */
  autoClosed?: boolean;
  interviewAt: string | null;
  mail: { kind: 'INTERVIEW' | 'RESULT'; status: string } | null;
  group: ResultGroup;
  todo: ResultTodo | null;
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
  kind: 'SCHEDULED' | 'OPENED' | 'CLOSING' | 'REMINDER' | 'EXPIRED';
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
    | 'RETAKE'
    | 'AUTO_CLOSE_ON'
    | 'AUTO_CLOSED'
    | 'PAPER_NOT_READY'
    | Decision;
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
