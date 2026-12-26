/** Turned down or kept for later. An old interview does not change that. */
export const recruitmentClosed = (data: any) =>
  data?.rejection?.status === 'REJECTED' || !!data?.talentPool?.tier;

/** Turned down by the system, because the test was not taken in time. */
export const TEST_NOT_TAKEN = 'TEST_NOT_TAKEN';
export const closedForTest = (data: any, attemptId = data?.rejection?.attemptId) =>
  data?.rejection?.status === 'REJECTED' &&
  data.rejection.scenario === TEST_NOT_TAKEN &&
  data.rejection.attemptId === attemptId;

export function candidateStage(c: {
  aiStatus: string;
  parsedSkillsJson: unknown;
}) {
  const data = c.parsedSkillsJson as any;
  if (data?.rejection?.status === 'REJECTED') return 'REJECTED';
  const meeting = data?.interviewSchedule;
  if (
    meeting?.status !== 'CANCELLED' &&
    (meeting?.googleMeetUrl || meeting?.status === 'SCHEDULED')
  )
    return 'INTERVIEW';
  if (data?.talentPool?.tier) return 'TALENT_POOL';
  if (c.aiStatus === 'PENDING') return 'PENDING';
  if (c.aiStatus === 'FAILED') return 'FAILED';
  if (data?.evaluation?.status === 'NEEDS_REVIEW') return 'NEEDS_REVIEW';
  return 'EVALUATED';
}
