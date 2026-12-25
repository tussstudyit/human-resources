export type JobStatus = 'OPEN' | 'CLOSED';

export interface JobPost {
  id: string;
  title: string;
  description: string;
  requirements: string;
  status: JobStatus;
  createdAt: string;
  updatedAt: string;
  department?: string;
  _count?: {
    candidates: number;
  };
}

export type AiStatus = 'PENDING' | 'DONE' | 'FAILED';

export interface InterviewerInfo {
  name: string;
  role: string;
  email: string;
  phone?: string;
}

export interface SalaryBenchmark {
  minSalary?: number;
  maxSalary?: number;
  currency?: string;
  formatted?: string;
  level?: string;
  rationale?: string;
}

export interface ScorecardRubricItem {
  pillar: string;
  weight: string;
  description: string;
  scoringLevels?: {
    excellent?: string;
    acceptable?: string;
    poor?: string;
  };
}

export interface MiniCodeChallenge {
  domain?: string;
  title?: string;
  taskDescription?: string;
  suggestedDuration?: string;
}

export interface InterviewScheduleInfo {
  time?: string;
  type?: 'ONLINE' | 'OFFICE' | string;
  status?: 'SCHEDULED' | 'COMPLETED' | 'CANCELLED' | string;
  location?: string;
  googleMeetUrl?: string;
  isRealGoogleMeet?: boolean;
  googleCalendarEventId?: string;
  googleCalendarHtmlLink?: string;
  interviewer?: InterviewerInfo;
  rsvpStatus?: 'PENDING_CONFIRMATION' | 'CONFIRMED' | 'RESCHEDULE_REQUESTED' | string;
  rsvpConfirmUrl?: string;
  rsvpRescheduleUrl?: string;
  scorecardRubric?: ScorecardRubricItem[];
  miniCodeChallenge?: MiniCodeChallenge;
}

export interface TalentPoolInfo {
  tier?: 'PRIORITY_TALENT_POOL' | 'RETAINED_TALENT_POOL' | 'GENERAL_TALENT_POOL' | string;
  status?: 'ARCHIVED' | 'ACTIVE' | string;
  scenario?: 'TOP_TALENT' | 'POST_INTERVIEW' | 'CV_SCREENING' | string;
  emailSent?: boolean;
  archivedAt?: string;
  recommendedNextRole?: string;
  tag?: string;
  detailedTalentTag?: string;
  candidateLevel?: string;
  reEngagementDate?: string;
  cxSurveyUrl?: string;
  suggestedSkills?: string[];
}

export interface ParsedSkillsData {
  application?: {salaryExpectation?: string | null; coverNote?: string | null};
  evaluation?: {
    id: string;
    status: string;
    approvalStatus: string;
    recommendation?: string;
    reviewReasons?: string[];
    evidenceCoverage?: number;
    criteria?: EvaluationCriterion[];
  };
  skills?: string[];
  coreSkills?: string[];
  secondarySkills?: string[];
  systemScaleScore?: number;
  practicalProjectScore?: number;
  practicalProjectHighlights?: string[];
  salaryBenchmark?: SalaryBenchmark;
  githubUrl?: string | null;
  interviewSchedule?: InterviewScheduleInfo;
  talentPool?: TalentPoolInfo;
  rejection?: {status:'REJECTED';emailSent:boolean;rejectedAt?:string;scenario?:string};
  decision?: string;
  recommendation?: string;
  summary?: string;
  interviewKit?: Array<{
    question: string;
    targetSkill: string;
    whyAsk: string;
    goodAnswerSignals: string;
  }>;
}

export interface EvaluationCriterion {
  id: string;
  weight: number;
  level: number;
  points: number;
  rule: string;
  evidence: Array<{quote: string; segmentId: string}>;
}
export interface EvaluationHistory {
  id: string;
  status: string;
  errorCode?: string;
  claimedAt?:string;
  finishedAt?:string;
  modelId?: string;
  createdAt: string;
  report?: {
    matchScore: number | null;
    interviewFocusPoints?:string[];
    missingRequirements?:string[];
    approvalStatus: string;
    summary?: string;
    reviewReasons?: string[];
    criteria?: EvaluationCriterion[];
  };
  events: Array<{id:string;type:string;data:Record<string,unknown>;createdAt:string}>;
}

export interface InterviewQuestion {
  id: string;
  position: number;
  text: string;
  expectedPoints: string[];
  prepSeconds: number;
  maxSeconds: number;
  maxTakes: number;
  answers?: InterviewAnswer[];
}
export interface InterviewAnswer {
  id: string;
  take: number;
  duration: number;
  updatedAt: string;
  metrics: {
    samples: number;
    forward: number;
    stable: number;
    absent: number;
    multiple: number;
  };
}
/** What the tracking link returns. HR-only fields are never part of it. */
export interface CandidateQuestion {
  id: string;
  position: number;
  text: string;
  prepSeconds: number;
  maxSeconds: number;
  maxTakes: number;
  submitted: boolean;
  takesUsed: number;
  canRecord: boolean;
}
export interface CandidateInterview {
  id: string;
  status: 'APPROVED' | 'SUBMITTED';
  deadline: string;
  alternative?: string | null;
  questions: CandidateQuestion[];
}
export interface InterviewSession {
  id: string;
  status: 'DRAFT' | 'APPROVED' | 'SUBMITTED' | 'CANCELLED' | string;
  errorCode?: string | null;
  deadline?: string | null;
  approvedAt?: string | null;
  submittedAt?: string | null;
  cancelledAt?: string | null;
  alternative?: string | null;
  alternativeNote?: string | null;
  createdAt: string;
  questions: InterviewQuestion[];
}

export type CandidateSkills = string[] | ParsedSkillsData | null;

export interface Candidate {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  cvUrl: string;
  parsedSkillsJson?: CandidateSkills;
  matchScore?: number | null;
  experienceYears?: number | null;
  summary?: string | null;
  aiStatus: AiStatus;
  jobId: string;
  _count?: { visionChecks: number };
  createdAt: string;
  updatedAt: string;
}

export interface ApplyJobPayload {
  jobId: string;
  name: string;
  email: string;
  phone?: string;
  salaryExpectation?: string;
  coverNote?: string;
  file_cv: File;
}

export type ToastType = 'success' | 'error' | 'warning' | 'info';

export interface ToastItem {
  id: string;
  type: ToastType;
  title: string;
  message?: string;
  duration?: number;
}

export interface ApplyApiError {
  status: number;
  message: string;
}

export interface CreateJobDto {
  title: string;
  description: string;
  requirements: string;
  status?: JobStatus;
}

export interface RecruitmentPipelineStats {
  pending: number;
  evaluated: number;
  interview: number;
  talentPool: number;
  rejected: number;
  failed?: number;
  review?: number;
}

export interface RecentCandidateEvaluation {
  id: string;
  name: string;
  email: string;
  jobId: string;
  jobTitle: string;
  matchScore: number | null;
  aiStatus: AiStatus;
  stage: 'PENDING' | 'EVALUATED' | 'INTERVIEW' | 'TALENT_POOL' | 'REJECTED' | 'FAILED' | 'NEEDS_REVIEW';
  poolTier?: string;
  meetUrl?: string;
  skills: string[];
  updatedAt: string;
}

export interface AiAgentStatusItem {
  id: string;
  name: string;
  roleTag: string;
  status: 'ONLINE' | 'ROADMAP' | 'OFFLINE';
  isLive: boolean;
  summary: string;
  workflows: string[];
  tasksProcessedCount: number;
  tasksProcessedLabel: string;
  lastActive: string | null;
}

export interface RecruitmentDashboardStats {
  totalJobs: number;
  openJobs: number;
  totalCandidates: number;
  avgMatchScore: number;
  pipeline: RecruitmentPipelineStats;
  recentEvaluations: RecentCandidateEvaluation[];
  agents: AiAgentStatusItem[];
}
