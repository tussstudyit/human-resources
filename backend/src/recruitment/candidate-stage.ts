/** Turned down or kept for later. An old interview does not change that. */
export const recruitmentClosed = (data: any) =>
  data?.rejection?.status === 'REJECTED' || !!data?.talentPool?.tier;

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
