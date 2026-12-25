import { signAction } from './action-links.js';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { JobStatus } from '@prisma/client';
import axios from 'axios';
import * as fs from 'fs';
import * as path from 'path';
import { randomUUID } from 'crypto';
import { AttemptService } from '../assessment/attempt.service.js';
import { EvaluationService } from './evaluation.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateJobDto } from './dto/create-job.dto.js';
import { UpdateJobDto } from './dto/update-job.dto.js';
import { ApplyJobDto } from './dto/apply-job.dto.js';
import { AiEvaluationDto } from './dto/ai-evaluation.dto.js';

import { prepareClip, folder, removeClip } from './interview-media.js';
import { removePhotos } from '../assessment/photo-files.js';

@Injectable()
export class RecruitmentService {
  private readonly logger = new Logger(RecruitmentService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly evaluations: EvaluationService,
    private readonly attempts?: AttemptService,
  ) {}

  // 1. PUBLIC: Get all OPEN jobs
  async getPublicJobs() {
    return this.prisma.jobPost.findMany({
      where: { status: JobStatus.OPEN },
      include: { _count: { select: { candidates: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  // 2. PUBLIC: Get single OPEN job by ID
  async getPublicJobById(id: string) {
    const job = await this.prisma.jobPost.findUnique({
      where: { id },
      include: { _count: { select: { candidates: true } } },
    });
    if (!job || job.status !== JobStatus.OPEN) {
      throw new NotFoundException('Job post not found');
    }
    return job;
  }

  // 3. HR ONLY: Admin get jobs (optional status filter: OPEN | CLOSED)
  async getAdminJobs(status?: JobStatus) {
    const where = status ? { status } : {};
    return this.prisma.jobPost.findMany({
      where,
      include: {
        _count: {
          select: { candidates: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  // 4. HR ONLY: Create a new job post
  async createJob(dto: CreateJobDto) {
    const job = await this.prisma.jobPost.create({
      data: {
        title: dto.title,
        description: dto.description,
        requirements: dto.requirements,
        status: dto.status || JobStatus.OPEN,
      },
    });
    await this.evaluations.ensureRubric(job.id);
    return job;
  }

  // 5. HR ONLY: Update job post
  async updateJob(id: string, dto: UpdateJobDto) {
    const existing = await this.prisma.jobPost.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Job post not found');
    }
    const job = await this.prisma.jobPost.update({
      where: { id },
      data: dto,
    });
    await this.evaluations.ensureRubric(job.id);
    return job;
  }

  // Keep applications and their history intact. Only empty jobs can be deleted.
  async deleteJob(id: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM job_posts WHERE id=${id} FOR UPDATE`;
      if (!(await tx.jobPost.findUnique({ where: { id } })))
        throw new NotFoundException('Job post not found');
      if (await tx.candidate.count({ where: { jobId: id } }))
        throw new ConflictException(
          'Vị trí đang có hồ sơ. Hãy đóng tin để giữ hồ sơ và lịch sử tuyển dụng.',
        );
      await tx.jobPost.delete({ where: { id } });
      return { message: 'Job post deleted successfully' };
    });
  }

  async getAllCandidates() {
    return this.prisma.candidate.findMany({
      include: { _count: { select: { visionChecks: true } } },
      orderBy: { matchScore: { sort: 'desc', nulls: 'last' } },
    });
  }

  // 7. HR ONLY: Get candidates for a job, sorted by matchScore desc (nulls last)
  async getJobCandidates(jobId: string) {
    const existing = await this.prisma.jobPost.findUnique({
      where: { id: jobId },
    });
    if (!existing) {
      throw new NotFoundException('Job post not found');
    }

    return this.prisma.candidate.findMany({
      where: { jobId },
      include: { _count: { select: { visionChecks: true } } },
      orderBy: {
        matchScore: { sort: 'desc', nulls: 'last' },
      },
    });
  }

  // 8. PUBLIC: Apply for job with file buffer validation & atomic write
  async applyJob(dto: ApplyJobDto, file?: Express.Multer.File) {
    // 1. Verify file buffer exists
    if (!file || !file.buffer) {
      throw new BadRequestException('CV file (file_cv) is required');
    }

    // 2. Validate %PDF- magic bytes directly on buffer
    if (
      file.buffer.length < 5 ||
      file.buffer.subarray(0, 5).toString('utf8') !== '%PDF-'
    ) {
      throw new BadRequestException(
        'Invalid PDF file format (failed magic bytes check)',
      );
    }

    // 3. Verify job exists
    const job = await this.prisma.jobPost.findUnique({
      where: { id: dto.jobId },
    });
    if (!job) {
      throw new NotFoundException('Job post not found');
    }

    // 4. Verify job is OPEN
    if (job.status !== JobStatus.OPEN) {
      throw new BadRequestException('This job post is closed for applications');
    }

    // 5. Verify no duplicate application for same email + jobId
    const existingCandidate = await this.prisma.candidate.findUnique({
      where: {
        email_jobId: {
          email: dto.email,
          jobId: dto.jobId,
        },
      },
    });
    if (existingCandidate) {
      throw new ConflictException('You have already applied for this job');
    }

    // 6. Write file to disk with unique uuid
    const filename = `${randomUUID()}.pdf`;
    const uploadsDir = path.join(process.cwd(), 'uploads', 'cv');
    const filePath = path.join(uploadsDir, path.basename(filename));

    await fs.promises.writeFile(filePath, file.buffer);

    // 7. Insert candidate record in DB; unlink file if DB insert fails
    let candidate;
    try {
      candidate = await this.prisma.candidate.create({
        data: {
          name: dto.name,
          email: dto.email,
          phone: dto.phone || null,
          cvUrl: filename,
          parsedSkillsJson: {
            application: {
              salaryExpectation: dto.salaryExpectation?.trim() || null,
              coverNote: dto.coverNote?.trim() || null,
            },
          },
          jobId: job.id,
          aiStatus: 'PENDING',
        },
      });
    } catch (dbError: any) {
      try {
        if (fs.existsSync(filePath)) {
          await fs.promises.unlink(filePath);
        }
      } catch (unlinkErr: any) {
        this.logger.warn(
          `Failed to clean up file ${filePath} after DB error: ${unlinkErr.message}`,
        );
      }

      if (dbError.code === 'P2002') {
        throw new ConflictException('You have already applied for this job');
      }
      throw new InternalServerErrorException('Failed to submit application');
    }

    // The application counts even if the test could not be scheduled; HR can
    // still invite the candidate from the profile.
    try {
      await this.attempts?.schedule(candidate.id, job.id, candidate.createdAt);
    } catch {
      this.logger.error(`Could not schedule a test for ${candidate.id}`);
    }

    // 8. Trigger non-blocking async webhook to n8n
    this.triggerN8nCvWebhook(candidate.id, job).catch((err) => {
      this.logger.warn(
        `Unexpected error in triggerN8nCvWebhook: ${err.message}`,
      );
      return this.prisma.candidate
        .updateMany({
          where: {
            id: candidate.id,
            latestEvaluationId: null,
            aiStatus: 'PENDING',
          },
          data: { aiStatus: 'FAILED' },
        })
        .catch(() =>
          this.logger.error('Could not mark candidate initialization failure'),
        );
    });

    return {
      ...candidate,
      trackingToken: signAction(candidate.id, candidate.jobId, 'track'),
    };
  }

  async applicationStatus(id: string) {
    const row = await this.prisma.candidate.findUnique({
      where: { id },
      select: {
        createdAt: true,
        aiStatus: true,
        job: { select: { title: true } },
        parsedSkillsJson: true,
      },
    });
    if (!row) throw new NotFoundException('Không tìm thấy hồ sơ');
    const data = row.parsedSkillsJson as any;
    const meeting = data?.interviewSchedule;
    const active =
      meeting?.status === 'SCHEDULED' &&
      !data?.rejection &&
      !data?.talentPool?.tier;
    const status =
      data?.rejection?.status === 'REJECTED'
        ? 'REJECTED'
        : data?.talentPool?.tier
          ? 'POOL'
          : active
            ? 'INTERVIEW'
            : row.aiStatus === 'PENDING'
              ? 'RECEIVED'
              : 'REVIEW';
    return {
      title: row.job.title,
      createdAt: row.createdAt,
      status,
      interview: active
        ? {
            time: meeting.time,
            rsvpStatus: meeting.rsvpStatus,
            meetUrl: /^https:\/\/meet\.google\.com\/[a-z0-9-]+$/i.test(
              meeting.googleMeetUrl,
            )
              ? meeting.googleMeetUrl
              : undefined,
            rsvpToken: meeting.evaluationId
              ? signAction(id, meeting.evaluationId, 'rsvp')
              : undefined,
          }
        : null,
    };
  }

  // 9. Webhook dispatcher to n8n (async non-blocking with 10s timeout)
  async triggerN8nCvWebhook(
    candidateId: string,
    job: { title: string; description: string; requirements: string },
  ) {
    const run = await this.evaluations.start(candidateId);
    const webhookUrl =
      process.env.N8N_CV_WEBHOOK || 'http://localhost:5679/webhook/process-cv';
    try {
      await axios.post(
        webhookUrl,
        { evaluationId: run.id },
        {
          timeout: 10000,
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': process.env.N8N_API_KEY || '',
          },
        },
      );
    } catch (err) {
      if (
        axios.isAxiosError(err) &&
        (err.code === 'ECONNREFUSED' ||
          [401, 403, 404].includes(err.response?.status ?? 0))
      ) {
        await this.evaluations.failBeforeClaim(run.id, candidateId);
        return { ...run, status: 'FAILED' };
      }
      await this.evaluations.dispatchFailed(run.id);
      this.logger.warn(
        `Evaluation ${run.id}: webhook acknowledgement unavailable; watchdog will reconcile`,
      );
    }
    return run;
  }

  // Legacy callback remains addressable, but must never overwrite versioned evaluations.
  async evaluateCandidate(_id: string, _dto: AiEvaluationDto) {
    throw new ConflictException(
      'Use the versioned evaluations/:id/result callback',
    );
  }

  // 11. HR ONLY: Re-evaluate candidate
  async reEvaluateCandidate(id: string) {
    const candidate = await this.prisma.candidate.findUnique({
      where: { id },
      include: { job: true },
    });
    if (!candidate) {
      throw new NotFoundException('Candidate not found');
    }

    const run = await this.triggerN8nCvWebhook(candidate.id, candidate.job);
    if (run.status === 'FAILED')
      throw new ConflictException(
        'Không kết nối được hệ thống chấm điểm tự động. Vui lòng thử lại sau.',
      );
    return {
      message: 'Đã tiếp nhận yêu cầu đánh giá.',
      candidateId: id,
      evaluationId: run.id,
      aiStatus: 'PENDING',
    };
  }

  // 12. Retrieve candidate CV file path for streaming
  async getCandidateCvPath(id: string) {
    const candidate = await this.prisma.candidate.findUnique({ where: { id } });
    if (!candidate) {
      throw new NotFoundException('Candidate not found');
    }

    const uploadsDir = path.join(process.cwd(), 'uploads', 'cv');
    const filePath = path.join(uploadsDir, path.basename(candidate.cvUrl));

    if (!fs.existsSync(filePath)) {
      throw new NotFoundException('CV file not found on disk');
    }

    return {
      filePath,
      filename: path.basename(candidate.cvUrl),
    };
  }

  async submitIntro(candidateId: string, buffer: Buffer, raw: string) {
    const { status } = await this.applicationStatus(candidateId);
    if (status === 'REJECTED' || status === 'POOL')
      throw new ConflictException('Hồ sơ đã đóng.');
    const clip = await prepareClip(buffer, raw);
    try {
      return await this.prisma.candidateVisionCheck.create({
        data: {
          candidateId,
          ...clip,
          faceDetected: true,
          singlePerson: true,
          lightingOk: true,
        },
        select: { id: true },
      });
    } catch (error) {
      await removeClip(clip.id);
      throw error;
    }
  }

  async checks(candidateId: string) {
    const rows = await this.prisma.candidateVisionCheck.findMany({
      where: { candidateId },
      orderBy: { createdAt: 'desc' },
    });
    return rows.flatMap(({ summaryNote, ...row }) => {
      try {
        const metrics = JSON.parse(summaryNote || 'null');
        return metrics?.version === 1 ? [{ ...row, metrics }] : [];
      } catch {
        return [];
      }
    });
  }

  async interviewFile(candidateId: string, id: string, kind: string) {
    if (kind !== 'portrait' && kind !== 'video') throw new NotFoundException();
    const row = await this.prisma.candidateVisionCheck.findFirst({
      where: { id, candidateId },
    });
    if (!row) throw new NotFoundException();
    return path.join(
      folder(id),
      kind === 'portrait' ? 'portrait.jpg' : 'intro.mp4',
    );
  }

  async deleteCandidate(id: string) {
    const removed = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM candidates WHERE id=${id} FOR UPDATE`;
      const candidate = await tx.candidate.findUnique({
        where: { id },
        include: {
          evaluations: {
            select: {
              status: true,
              events: { select: { type: true, data: true } },
            },
          },
        },
      });
      if (!candidate) throw new NotFoundException('Candidate not found');
      const processing =
        candidate.aiStatus === 'PENDING' ||
        candidate.evaluations.some(
          (run) =>
            ['PENDING', 'PROCESSING'].includes(run.status) ||
            run.events.some((event) => {
              const data = event.data as Record<string, unknown> | null;
              return (
                event.type === 'DELIVERY_REQUESTED' &&
                ['PENDING', 'PROCESSING', 'UNKNOWN'].includes(
                  String(data?.status),
                )
              );
            }),
        );
      if (processing)
        throw new ConflictException(
          'Hồ sơ đang được xử lý hoặc có yêu cầu gửi chưa xác nhận. Vui lòng kiểm tra trạng thái trước khi xóa.',
        );
      const shared = await tx.candidate.count({
        where: { cvUrl: candidate.cvUrl, id: { not: id } },
      });
      const clips = await tx.candidateVisionCheck.findMany({
        where: { candidateId: id },
        select: { id: true },
      });
      const answers = await tx.interviewAnswer.findMany({
        where: {
          videoPath: { not: null },
          question: { session: { candidateId: id } },
        },
        select: { videoPath: true },
      });
      const attempts = await tx.testAttempt.findMany({
        where: { candidateId: id },
        select: { id: true },
      });
      await tx.candidate.delete({ where: { id } });
      return {
        cvUrl: candidate.cvUrl,
        shared: shared > 0,
        attempts: attempts.map((a) => a.id),
        clips: [...clips.map((c) => c.id), ...answers.map((a) => a.videoPath!)],
      };
    });
    let fileCleanupPending = false;
    for (const attempt of removed.attempts) {
      try {
        await removePhotos(attempt);
      } catch {
        fileCleanupPending = true;
        this.logger.error('Test photo cleanup pending: ' + attempt);
      }
    }
    for (const clip of removed.clips) {
      try {
        await removeClip(clip);
      } catch {
        fileCleanupPending = true;
        this.logger.error('Interview cleanup pending: ' + clip);
      }
    }
    if (!removed.shared) {
      try {
        await fs.promises.unlink(
          path.join(
            process.cwd(),
            'uploads',
            'cv',
            path.basename(removed.cvUrl),
          ),
        );
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
          fileCleanupPending = true;
          this.logger.error(
            `Candidate ${id} deleted; CV file cleanup requires attention`,
          );
        }
      }
    }
    return { success: true, id, fileCleanupPending };
  }

  // 13. HR & DASHBOARD: Aggregated recruitment & n8n metrics
  async getStats() {
    const [totalJobs, openJobs, candidates] = await Promise.all([
      this.prisma.jobPost.count(),
      this.prisma.jobPost.count({ where: { status: JobStatus.OPEN } }),
      this.prisma.candidate.findMany({
        include: {
          job: {
            select: { id: true, title: true },
          },
        },
        orderBy: { updatedAt: 'desc' },
      }),
    ]);

    const pipeline = {
      pending: 0,
      evaluated: 0,
      interview: 0,
      talentPool: 0,
      rejected: 0,
      failed: 0,
      review: 0,
    };
    let scoreSum = 0;
    let scoreCount = 0;

    for (const c of candidates) {
      const key = {
        PENDING: 'pending',
        EVALUATED: 'evaluated',
        INTERVIEW: 'interview',
        TALENT_POOL: 'talentPool',
        REJECTED: 'rejected',
        FAILED: 'failed',
        NEEDS_REVIEW: 'review',
      } as const;
      pipeline[key[candidateStage(c)]]++;
      if (c.matchScore !== null && c.matchScore !== undefined) {
        scoreSum += c.matchScore;
        scoreCount++;
      }
    }

    const avgMatchScore =
      scoreCount > 0 ? Math.round((scoreSum / scoreCount) * 10) / 10 : 0;

    const recentEvaluations = candidates.slice(0, 5).map((c) => {
      const parsed = c.parsedSkillsJson as any;
      let skills: string[] = [];
      const stage = candidateStage(c);
      if (Array.isArray(parsed)) skills = parsed;
      else if (Array.isArray(parsed?.skills)) skills = parsed.skills;
      const poolTier =
        stage === 'TALENT_POOL' ? parsed?.talentPool?.tier : undefined;
      const meetUrl =
        stage === 'INTERVIEW'
          ? parsed?.interviewSchedule?.googleMeetUrl
          : undefined;
      return {
        id: c.id,
        name: c.name,
        email: c.email,
        jobId: c.jobId,
        jobTitle: c.job?.title || 'Chưa phân loại',
        matchScore: c.matchScore,
        aiStatus: c.aiStatus,
        stage,
        poolTier,
        meetUrl,
        skills: skills.slice(0, 4),
        updatedAt: c.updatedAt.toISOString(),
      };
    });

    const engineHealthy = (await this.automationHealth()).ready;
    const agents = [
      {
        id: 'recruitment-agent',
        name: 'AI Recruitment Agent',
        roleTag: 'Tuyển dụng',
        status: engineHealthy ? ('ONLINE' as const) : ('OFFLINE' as const),
        isLive: engineHealthy,
        summary:
          'Tự động bóc tách CV, chấm điểm tương thích ứng viên & duyệt bán tự động trước khi xếp lịch phỏng vấn.',
        workflows: ['WF_04', 'WF_05', 'WF_06'],
        tasksProcessedCount: candidates.length,
        tasksProcessedLabel: `${candidates.length} hồ sơ đã tiếp nhận`,
        lastActive: candidates[0]?.updatedAt
          ? candidates[0].updatedAt.toISOString()
          : new Date().toISOString(),
      },
    ];

    return {
      totalJobs,
      openJobs,
      totalCandidates: candidates.length,
      avgMatchScore,
      pipeline,
      recentEvaluations,
      agents,
    };
  }

  async automationHealth() {
    const base =
      process.env.N8N_URL ||
      new URL(process.env.N8N_CV_WEBHOOK || 'http://localhost:5679').origin;
    const ready = await axios
      .get(base.replace(/\/$/, '') + '/healthz/readiness', { timeout: 2000 })
      .then((r) => r.status === 200)
      .catch(() => false);
    return { ready };
  }

  async getRecruitmentStats() {
    return this.getStats();
  }

  // 14. Schedule candidate interview & create Google Meet
  async scheduleInterview(
    id: string,
    interviewType: string = 'ONLINE',
    start?: string,
    interviewer?: string,
  ) {
    return this.evaluations.followup(id, 'INTERVIEW', {
      interviewType,
      start,
      interviewer,
    });
  }

  // 15. Archive candidate into talent pool & send notification
  async archiveTalentPool(id: string, scenario: string = 'TOP_TALENT') {
    return this.evaluations.followup(id, 'TALENT_POOL', { stage: scenario });
  }

  async archiveCandidateTalentPool(candidateId: string, scenario?: string) {
    return this.archiveTalentPool(candidateId, scenario);
  }

  async rejectCandidate(id: string, scenario = 'CV_SCREENING') {
    return this.evaluations.followup(id, 'TALENT_POOL', {
      stage: scenario,
      decision: 'REJECT',
    });
  }

  // 14. PUBLIC: Handle candidate RSVP response from interview invite email
  async handleCandidateRsvp(
    candidateId: string,
    status: string,
    evaluationId: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM candidates WHERE id=${candidateId} FOR UPDATE`;
      const candidate = await tx.candidate.findUnique({
        where: { id: candidateId },
      });
      if (!candidate) {
        throw new NotFoundException('Candidate not found');
      }

      const normalizedStatus = String(status).toUpperCase();
      if (
        !['CONFIRMED', 'RESCHEDULE', 'RESCHEDULE_REQUESTED'].includes(
          normalizedStatus,
        )
      )
        throw new BadRequestException('Invalid RSVP status');
      const isReschedule = normalizedStatus !== 'CONFIRMED';
      const newStatus = isReschedule ? 'RESCHEDULE_REQUESTED' : 'CONFIRMED';

      const existingJson = (candidate.parsedSkillsJson as any) || {};
      const existingSchedule = existingJson.interviewSchedule || {};

      if (
        (existingSchedule.evaluationId || candidate.latestEvaluationId) !==
          evaluationId ||
        existingSchedule.status !== 'SCHEDULED' ||
        existingJson.rejection ||
        existingJson.talentPool?.tier ||
        !(Date.parse(existingSchedule.time) + 3600000 > Date.now())
      )
        throw new ConflictException('Lịch không còn hiệu lực.');
      const updatedSchedule = {
        ...existingSchedule,
        rsvpStatus: newStatus,
        rsvpUpdatedAt: new Date().toISOString(),
      };

      await tx.candidate.update({
        where: { id: candidateId },
        data: {
          parsedSkillsJson: {
            ...existingJson,
            interviewSchedule: updatedSchedule,
          },
        },
      });

      return {
        candidateName: candidate.name,
        status: newStatus,
        dateTimeFormatted:
          existingSchedule.dateTimeFormatted || 'Thời gian đã hẹn',
      };
    });
  }
}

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
