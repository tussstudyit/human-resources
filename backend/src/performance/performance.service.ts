import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { AiService } from '../ai/ai.service.js';
import {
  buildPerformance360SummaryPrompt,
  buildPerformanceReminderPrompt,
  invokeLocalLlmJson,
} from '../ai/prompts/index.js';

export interface GeneratedPerformance360Summary {
  executiveSummary: string;
  strengths: string[];
  improvementAreas: string[];
  improvementPlan: string[];
  draftSubject: string;
  draftBody: string;
}

@Injectable()
export class PerformanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly aiService: AiService,
  ) {}

  private computeRatingBand(scorePercent: number): string {
    if (scorePercent >= 95) return 'Hạng A+ (Xuất sắc)';
    if (scorePercent >= 85) return 'Hạng A (Vượt kỳ vọng)';
    if (scorePercent >= 75) return 'Hạng B (Đạt chuẩn)';
    if (scorePercent >= 65) return 'Hạng C (Cần cải thiện — IDP 30–60 ngày)';
    return 'Hạng D (Kế hoạch hỗ trợ PIP 60 ngày)';
  }

  private buildMagicLink(user: { id: string; fullName: string; email: string }, period: string) {
    const token = Buffer.from(`${user.id}:${period}:static`).toString('base64url');
    const frontendBase = process.env.FRONTEND_URL || 'https://cvresources.tech';
    return `${frontendBase}/bieu-mau-danh-gia-360?token=${token}&period=${encodeURIComponent(period)}&name=${encodeURIComponent(user.fullName)}&email=${encodeURIComponent(user.email)}&userId=${user.id}`;
  }

  // Lấy danh sách KPI của 1 user
  async getUserKpis(userId: string) {
    return this.prisma.kpiMetric.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  }

  // Lấy danh sách KPI toàn công ty hoặc lọc theo userId & period (dùng cho HR/Manager & Employee)
  async listKpis(
    actor: { id: string; role: string },
    filters?: { userId?: string; period?: string },
  ) {
    const isHr = actor.role === 'HR' || actor.role === 'MANAGER';
    const where: any = {};
    if (!isHr) {
      where.userId = actor.id;
    } else if (filters?.userId) {
      where.userId = filters.userId;
    }
    if (filters?.period && filters.period !== 'ALL') {
      where.period = filters.period;
    }

    const items = await this.prisma.kpiMetric.findMany({
      where,
      include: {
        user: {
          select: {
            id: true,
            fullName: true,
            email: true,
            department: { select: { name: true } },
          },
        },
      },
      orderBy: [{ period: 'desc' }, { createdAt: 'desc' }],
    });

    const enriched = items.map((k) => {
      const completionPercent =
        k.targetValue > 0
          ? Math.round((k.actualValue / k.targetValue) * 100)
          : 0;
      return {
        ...k,
        completionPercent,
        employeeName: k.user?.fullName || 'Nhân sự',
        employeeEmail: k.user?.email || '',
        department: k.user?.department?.name || 'Toàn công ty',
      };
    });

    const avgCompletionPercent =
      enriched.length > 0
        ? Number(
            (
              enriched.reduce((acc, item) => acc + item.completionPercent, 0) /
              enriched.length
            ).toFixed(1),
          )
        : 0;

    return {
      total: enriched.length,
      avgCompletionPercent,
      items: enriched,
    };
  }

  // Thêm mới KPI metric (CHỈ HR / MANAGER mới có quyền thiết lập & giao KPI)
  async upsertKpi(
    userId: string,
    dto: {
      userId?: string;
      metricName: string;
      targetValue: number;
      actualValue: number;
      period: string;
    },
    actorRole = 'EMPLOYEE',
  ) {
    const isHr = actorRole === 'HR' || actorRole === 'MANAGER';
    if (!isHr) {
      throw new ForbiddenException(
        'Chỉ Quản trị HR hoặc Quản lý mới có quyền tạo chỉ số KPI',
      );
    }
    if (!dto.metricName?.trim()) {
      throw new BadRequestException('Tên chỉ số KPI là bắt buộc');
    }
    const targetValue = Number(dto.targetValue);
    const actualValue = Number(dto.actualValue);
    if (!Number.isFinite(targetValue) || targetValue <= 0) {
      throw new BadRequestException('Giá trị mục tiêu KPI phải lớn hơn 0');
    }
    if (!Number.isFinite(actualValue) || actualValue < 0) {
      throw new BadRequestException('Giá trị thực tế KPI không được âm');
    }
    const targetUserId = dto.userId || userId;

    return this.prisma.kpiMetric.create({
      data: {
        userId: targetUserId,
        metricName: dto.metricName.trim(),
        targetValue,
        actualValue,
        period: (dto.period || '2026-Q4').trim(),
      },
    });
  }

  async updateKpi(
    kpiId: string,
    actor: { id: string; role: string },
    dto: Partial<{
      metricName: string;
      targetValue: number;
      actualValue: number;
      period: string;
    }>,
  ) {
    const isHr = actor.role === 'HR' || actor.role === 'MANAGER';
    if (!isHr) {
      throw new ForbiddenException(
        'Nhân viên không có quyền chỉnh sửa mục tiêu hoặc kết quả KPI',
      );
    }
    const existing = await this.prisma.kpiMetric.findUnique({
      where: { id: kpiId },
    });
    if (!existing) {
      throw new NotFoundException('Không tìm thấy chỉ số KPI');
    }
    if (
      dto.targetValue !== undefined &&
      (!Number.isFinite(Number(dto.targetValue)) || Number(dto.targetValue) <= 0)
    ) {
      throw new BadRequestException('Giá trị mục tiêu KPI phải lớn hơn 0');
    }
    if (
      dto.actualValue !== undefined &&
      (!Number.isFinite(Number(dto.actualValue)) || Number(dto.actualValue) < 0)
    ) {
      throw new BadRequestException('Giá trị thực tế KPI không được âm');
    }

    return this.prisma.kpiMetric.update({
      where: { id: kpiId },
      data: {
        ...(dto.metricName !== undefined
          ? { metricName: dto.metricName.trim() }
          : {}),
        ...(dto.targetValue !== undefined
          ? { targetValue: Number(dto.targetValue) }
          : {}),
        ...(dto.actualValue !== undefined
          ? { actualValue: Number(dto.actualValue) }
          : {}),
        ...(dto.period !== undefined ? { period: dto.period.trim() } : {}),
      },
    });
  }

  async deleteKpi(kpiId: string, actor: { id: string; role: string }) {
    const isHr = actor.role === 'HR' || actor.role === 'MANAGER';
    if (!isHr) {
      throw new ForbiddenException('Chỉ Quản trị HR hoặc Quản lý mới có quyền xóa KPI');
    }
    const existing = await this.prisma.kpiMetric.findUnique({
      where: { id: kpiId },
    });
    if (!existing) {
      throw new NotFoundException('Không tìm thấy chỉ số KPI');
    }
    await this.prisma.kpiMetric.delete({ where: { id: kpiId } });
    return { deleted: true, id: kpiId };
  }

  // Khởi tạo KPI mẫu nếu user chưa có dữ liệu KPI
  async seedDefaultKpis(userId: string) {
    const existingCount = await this.prisma.kpiMetric.count({ where: { userId } });
    if (existingCount > 0) return this.getUserKpis(userId);

    const defaultKpis = [
      {
        userId,
        metricName: 'Tỷ lệ hoàn thành Sprint đúng hạn (%)',
        targetValue: 90,
        actualValue: 92,
        period: '2026-Q4',
      },
      {
        userId,
        metricName: 'Chất lượng bàn giao & Code Review (/100)',
        targetValue: 85,
        actualValue: 88,
        period: '2026-Q4',
      },
      {
        userId,
        metricName: 'Điểm hài lòng phối hợp liên phòng ban (%)',
        targetValue: 85,
        actualValue: 80,
        period: '2026-Q4',
      },
    ];

    await this.prisma.kpiMetric.createMany({ data: defaultKpis });
    return this.getUserKpis(userId);
  }

  // Tạo đánh giá 360 feedback
  async createFeedback(
    reviewerId: string,
    dto: { revieweeId: string; score: number; comment?: string; period: string },
  ) {
    if (!dto.revieweeId) {
      throw new BadRequestException('Cần chọn nhân sự được đánh giá');
    }
    return this.prisma.feedback.create({
      data: {
        reviewerId,
        revieweeId: dto.revieweeId,
        score: Math.min(5, Math.max(1, Number(dto.score) || 3)),
        comment: dto.comment?.trim() || null,
        period: (dto.period || '2026-Q4').trim(),
      },
    });
  }

  async listFeedbacks(
    actor: { id: string; role: string },
    filters?: { revieweeId?: string; period?: string },
  ) {
    const isHr = actor.role === 'HR' || actor.role === 'MANAGER';
    const where: any = {};
    if (!isHr) {
      where.revieweeId = actor.id;
    } else if (filters?.revieweeId) {
      where.revieweeId = filters.revieweeId;
    }
    if (filters?.period && filters.period !== 'ALL') {
      where.period = filters.period;
    }

    return this.prisma.feedback.findMany({
      where,
      include: {
        reviewer: { select: { id: true, fullName: true, email: true } },
        reviewee: {
          select: {
            id: true,
            fullName: true,
            email: true,
            department: { select: { name: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async updateFeedback(
    feedbackId: string,
    actor: { id: string; role: string },
    dto: Partial<{ score: number; comment: string; period: string }>,
  ) {
    const isHr = actor.role === 'HR' || actor.role === 'MANAGER';
    if (!isHr) {
      throw new ForbiddenException(
        'Chỉ Quản trị HR hoặc Quản lý mới có quyền điều chỉnh phản hồi 360° sau khi nộp',
      );
    }
    const existing = await this.prisma.feedback.findUnique({
      where: { id: feedbackId },
    });
    if (!existing) {
      throw new NotFoundException('Không tìm thấy phản hồi 360°');
    }

    return this.prisma.feedback.update({
      where: { id: feedbackId },
      data: {
        ...(dto.score !== undefined
          ? { score: Math.min(5, Math.max(1, Math.round(Number(dto.score)))) }
          : {}),
        ...(dto.comment !== undefined ? { comment: dto.comment.trim() } : {}),
        ...(dto.period !== undefined ? { period: dto.period.trim() } : {}),
      },
    });
  }

  async deleteFeedback(
    feedbackId: string,
    actor: { id: string; role: string },
  ) {
    const isHr = actor.role === 'HR' || actor.role === 'MANAGER';
    if (!isHr) {
      throw new ForbiddenException(
        'Chỉ Quản trị HR hoặc Quản lý mới có quyền xóa phản hồi 360°',
      );
    }
    const existing = await this.prisma.feedback.findUnique({
      where: { id: feedbackId },
    });
    if (!existing) {
      throw new NotFoundException('Không tìm thấy phản hồi 360°');
    }
    await this.prisma.feedback.delete({ where: { id: feedbackId } });
    return { deleted: true, id: feedbackId };
  }

  // Lấy các đánh giá feedback mà user nhận được
  async getMyReceivedFeedbacks(userId: string) {
    return this.prisma.feedback.findMany({
      where: { revieweeId: userId },
      include: { reviewer: { select: { id: true, fullName: true, email: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  // Tổng hợp dữ liệu Dashboard so sánh KPI
  async getDashboardSummary(userId: string) {
    const kpis = await this.getUserKpis(userId);
    const feedbacks = await this.getMyReceivedFeedbacks(userId);

    const totalKpis = kpis.length;
    const avgCompletion =
      totalKpis > 0
        ? kpis.reduce(
            (acc: number, k: any) =>
              acc + (k.actualValue / (k.targetValue || 1)) * 100,
            0,
          ) / totalKpis
        : 0;

    const avgFeedbackScore =
      feedbacks.length > 0
        ? feedbacks.reduce((acc: number, f: any) => acc + f.score, 0) /
          feedbacks.length
        : 0;

    return {
      totalKpis,
      avgCompletionPercentage: Math.round(avgCompletion),
      avgFeedbackScore: Number(avgFeedbackScore.toFixed(1)),
      kpis,
      feedbacks,
    };
  }

  // Ghi nhận phản hồi đánh giá 360 công khai từ biểu mẫu Web
  async createFeedbackPublic(dto: {
    userId?: string;
    revieweeId?: string;
    email?: string;
    employeeName?: string;
    score: number;
    comment?: string;
    period?: string;
  }) {
    let reviewee = null;
    const targetId = dto.revieweeId || dto.userId;
    if (targetId && targetId !== 'usr-emp' && targetId.length > 10) {
      reviewee = await this.prisma.user.findUnique({ where: { id: targetId } });
    }
    if (!reviewee && dto.email) {
      reviewee = await this.prisma.user.findUnique({
        where: { email: dto.email.trim() },
      });
    }
    if (!reviewee && dto.employeeName) {
      const matchingUsers = await this.prisma.user.findMany({
        where: {
          fullName: { equals: dto.employeeName.trim(), mode: 'insensitive' },
        },
      });
      if (matchingUsers.length === 1) {
        reviewee = matchingUsers[0];
      }
    }

    if (!reviewee) {
      return null;
    }

    const period = dto.period || '2026-Q4';

    const existing = await this.prisma.feedback.findFirst({
      where: { reviewerId: reviewee.id, revieweeId: reviewee.id, period },
    });

    if (existing) {
      return this.prisma.feedback.update({
        where: { id: existing.id },
        data: {
          score: Number(dto.score) || existing.score,
          comment: dto.comment || existing.comment,
        },
      });
    }

    return this.prisma.feedback.create({
      data: {
        reviewerId: reviewee.id,
        revieweeId: reviewee.id,
        score: Number(dto.score) || 5,
        comment: dto.comment || 'Tự đánh giá qua biểu mẫu 360°',
        period,
      },
    });
  }

  // Lấy chi tiết đánh giá 360 đã nộp của nhân viên
  async getFeedbackDetail(userId?: string, email?: string, period = '2026-Q4') {
    let user = null;
    if (userId && userId !== 'usr-emp' && userId.length > 10) {
      user = await this.prisma.user.findUnique({ where: { id: userId } });
    }
    if (!user && email) {
      user = await this.prisma.user.findUnique({ where: { email: email.trim() } });
    }
    if (!user) return null;

    const feedback = await this.prisma.feedback.findFirst({
      where: { revieweeId: user.id, period },
      orderBy: { createdAt: 'desc' },
    });

    if (!feedback) return null;

    return {
      feedbackId: feedback.id,
      userId: user.id,
      fullName: user.fullName,
      email: user.email,
      period: feedback.period,
      score: feedback.score,
      comment: feedback.comment,
      submittedAt: feedback.createdAt,
    };
  }

  async getEmployeesForReview(period = '2026-Q4', includeSensitiveMetrics = false) {
    const users = await this.prisma.user.findMany({
      where: { isActive: true },
      include: {
        department: true,
        feedbackReceived: {
          where: { period },
          select: { id: true, score: true, period: true, comment: true },
        },
        ...(includeSensitiveMetrics
          ? {
              kpiMetrics: {
                where: period !== 'ALL' ? { period } : undefined,
                select: { id: true, actualValue: true, targetValue: true, period: true },
              },
            }
          : {}),
      },
      orderBy: { fullName: 'asc' },
    });

    return users.map((u: any, index: number) => {
      const hasFeedback = u.feedbackReceived && u.feedbackReceived.length > 0;
      const deptName = u.department?.name || 'Toàn công ty';
      const roleTitle =
        u.role === 'HR'
          ? 'HR Specialist'
          : u.role === 'MANAGER'
            ? 'Manager'
            : 'Nhân sự';
      const magicLink = this.buildMagicLink(u, period);

      const base = {
        id: index + 1,
        userId: u.id,
        name: u.fullName,
        email: u.email,
        role: roleTitle,
        dept: deptName,
        status: hasFeedback ? 'Đã hoàn thành' : 'Chờ nộp',
        completed: hasFeedback,
        magicLink,
        reminded: false,
      };

      if (!includeSensitiveMetrics) {
        return base;
      }

      const avgFeedbackScore = hasFeedback
        ? Number(
            (
              u.feedbackReceived.reduce((s: number, f: any) => s + f.score, 0) /
              u.feedbackReceived.length
            ).toFixed(1),
          )
        : null;
      const kpiList = Array.isArray(u.kpiMetrics) ? u.kpiMetrics : [];
      const avgKpiPercent =
        kpiList.length > 0
          ? Math.round(
              kpiList.reduce(
                (s: number, k: any) =>
                  s + Math.min(120, (k.actualValue / (k.targetValue || 1)) * 100),
                0,
              ) / kpiList.length,
            )
          : null;

      return {
        ...base,
        avgFeedbackScore,
        avgKpiPercent,
      };
    });
  }

  /**
   * POST /performance/ai-summary
   * Gọi Local LLM + RAG (KB-PERF-01, KB-PERF-02) tóm tắt góp ý đa chiều 360°,
   * đề xuất kế hoạch cải thiện năng lực và tạo bản nháp email qua Cổng Duyệt Bán Tự Động trước khi kích hoạt WF_09.
   */
  async generateAiPerformanceSummary(dto: {
    userId?: string;
    period?: string;
    createProposal?: boolean;
  }) {
    const period = (dto.period || '2026-Q4').trim();

    let targetUser = null;
    if (dto.userId) {
      targetUser = await this.prisma.user.findUnique({
        where: { id: dto.userId },
        include: { department: { select: { name: true } } },
      });
      if (!targetUser) {
        throw new NotFoundException('Không tìm thấy nhân sự để tổng hợp 360°');
      }
    }

    const kpis = await this.prisma.kpiMetric.findMany({
      where: {
        ...(targetUser ? { userId: targetUser.id } : {}),
        ...(period !== 'ALL' ? { period } : {}),
      },
      include: { user: { select: { fullName: true } } },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });

    const feedbacks = await this.prisma.feedback.findMany({
      where: {
        ...(targetUser ? { revieweeId: targetUser.id } : {}),
        ...(period !== 'ALL' ? { period } : {}),
      },
      include: {
        reviewer: { select: { fullName: true } },
        reviewee: { select: { fullName: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });

    const kpiAveragePercent =
      kpis.length > 0
        ? Math.round(
            kpis.reduce(
              (acc, k) =>
                acc + Math.min(120, (k.actualValue / (k.targetValue || 1)) * 100),
              0,
            ) / kpis.length,
          )
        : 0;

    const feedbackAverageScore =
      feedbacks.length > 0
        ? Number(
            (
              feedbacks.reduce((acc, f) => acc + f.score, 0) / feedbacks.length
            ).toFixed(2),
          )
        : 0;

    // 60% KPI + 40% 360° (quy đổi điểm 5 sao -> thang 100%)
    const feedbackPercent = feedbackAverageScore * 20;
    const weightedScorePercent =
      kpis.length > 0 && feedbacks.length > 0
        ? Math.round(kpiAveragePercent * 0.6 + feedbackPercent * 0.4)
        : kpis.length > 0
          ? kpiAveragePercent
          : Math.round(feedbackPercent);
    const ratingBand = this.computeRatingBand(weightedScorePercent);

    const kb = await this.aiService.retrieveContext(
      'quy chế đánh giá hiệu suất 360 độ 60% KPI 40% xếp loại kế hoạch cải thiện năng lực IDP PIP',
      'HR',
      'PERFORMANCE',
      3,
    );

    const employeeName = targetUser?.fullName || 'Toàn bộ nhân sự UpCareer';
    const employeeEmail = targetUser?.email || 'hr@upcareer.vn';
    const department = targetUser?.department?.name || 'Toàn công ty';
    const magicLink = targetUser
      ? this.buildMagicLink(targetUser, period)
      : `${process.env.FRONTEND_URL || 'https://cvresources.tech'}/bieu-mau-danh-gia-360?period=${encodeURIComponent(period)}`;

    const kpisText = kpis
      .slice(0, 10)
      .map(
        (k) =>
          `- ${k.metricName} (${k.period}): Thực tế ${k.actualValue} / Mục tiêu ${k.targetValue} (${Math.round((k.actualValue / (k.targetValue || 1)) * 100)}%)`,
      )
      .join('\n');

    const feedbacksText = feedbacks
      .slice(0, 10)
      .map(
        (f) =>
          `- [${f.score}/5] ${f.reviewer?.fullName || 'Đồng nghiệp'} nhận xét: "${f.comment || 'Không có ghi chú'}"`,
      )
      .join('\n');

    const fallback = (): GeneratedPerformance360Summary => {
      const belowTargetKpis = kpis.filter((k) => k.actualValue < k.targetValue);
      return {
        executiveSummary: `Trong kỳ ${period}, ${employeeName} đạt mức hoàn thành KPI trung bình ${kpiAveragePercent}% và điểm phản hồi 360° ${feedbackAverageScore}/5 (${feedbacks.length} lượt góp ý). Điểm tổng hợp theo tỷ trọng 60/40 đạt ${weightedScorePercent}% — tương ứng ${ratingBand}.`,
        strengths:
          kpis.length > 0
            ? [
                `Duy trì tiến độ ổn định ở các chỉ số KPI trọng yếu (TB ${kpiAveragePercent}%).`,
                feedbacks.length > 0
                  ? `Nhận được ${feedbacks.length} lượt phản hồi 360° với điểm trung bình ${feedbackAverageScore}/5.`
                  : 'Chủ động bám sát mục tiêu công việc theo kỳ đánh giá.',
              ]
            : ['Đang cập nhật dữ liệu KPI định lượng theo kỳ đánh giá hiện tại.'],
        improvementAreas:
          belowTargetKpis.length > 0
            ? belowTargetKpis
                .slice(0, 3)
                .map(
                  (k) =>
                    `Chỉ số "${k.metricName}" hiện đạt ${k.actualValue}/${k.targetValue} — cần bổ sung kế hoạch tăng tốc.`,
                )
            : feedbacks.length === 0
              ? ['Chưa hoàn tất biểu mẫu tự đánh giá & phản hồi chéo 360° trong kỳ.']
              : ['Tiếp tục củng cố kỹ năng phối hợp liên phòng ban để nâng xếp loại kỳ tới.'],
        improvementPlan: [
          'Tổ chức phiên trao đổi 1-on-1 giữa Quản lý trực tiếp và nhân sự trong 05 ngày làm việc tới để thống nhất mục tiêu kỳ mới.',
          'Kết nối các khoảng trống kỹ năng liên quan sang Kế hoạch Phát triển Cá nhân (IDP) tại mục Đào tạo.',
          feedbacks.length === 0
            ? `Hoàn tất Biểu mẫu Đánh giá 360° kỳ ${period} qua đường dẫn định danh cá nhân.`
            : 'Theo dõi định kỳ tiến độ KPI hàng tháng nhằm duy trì ổn định mức từ Hạng A trở lên.',
        ],
        draftSubject: `[UpCareer Hiệu Suất] Tổng hợp đánh giá 360° & Kế hoạch phát triển kỳ ${period} — ${employeeName}`,
        draftBody: `Xin chào ${employeeName}, Phòng Nhân sự gửi bạn bản tóm tắt kết quả đánh giá hiệu suất kỳ ${period} (KPI TB: ${kpiAveragePercent}%, điểm 360°: ${feedbackAverageScore}/5, xếp loại dự kiến: ${ratingBand}). Vui lòng xem chi tiết hoặc hoàn tất bổ sung biểu mẫu đánh giá 360° trong vòng 05 ngày làm việc để Quản lý và HR đồng hành xây dựng lộ trình phát triển kỳ tới.`,
      };
    };

    const prompt = buildPerformance360SummaryPrompt({
      employeeName,
      employeeEmail,
      department,
      period,
      kpiAveragePercent,
      feedbackAverageScore,
      weightedScorePercent,
      ratingBand,
      kpisText,
      feedbacksText,
      kbContext: kb.contextBlock,
    });

    const llmResult = await invokeLocalLlmJson<GeneratedPerformance360Summary>(
      prompt.systemPrompt,
      prompt.userPrompt,
      fallback,
      (parsed, fb) => ({
        executiveSummary:
          typeof parsed.executiveSummary === 'string' && parsed.executiveSummary.trim()
            ? parsed.executiveSummary.trim()
            : fb.executiveSummary,
        strengths:
          Array.isArray(parsed.strengths) && parsed.strengths.length > 0
            ? parsed.strengths.map((s) => String(s).trim()).filter(Boolean)
            : fb.strengths,
        improvementAreas:
          Array.isArray(parsed.improvementAreas) && parsed.improvementAreas.length > 0
            ? parsed.improvementAreas.map((s) => String(s).trim()).filter(Boolean)
            : fb.improvementAreas,
        improvementPlan:
          Array.isArray(parsed.improvementPlan) && parsed.improvementPlan.length > 0
            ? parsed.improvementPlan.map((s) => String(s).trim()).filter(Boolean)
            : fb.improvementPlan,
        draftSubject:
          typeof parsed.draftSubject === 'string' && parsed.draftSubject.trim()
            ? parsed.draftSubject.trim()
            : fb.draftSubject,
        draftBody:
          typeof parsed.draftBody === 'string' && parsed.draftBody.trim()
            ? parsed.draftBody.trim()
            : fb.draftBody,
      }),
    );

    const summary = llmResult.data;

    let proposal = null;
    if (dto.createProposal !== false && targetUser) {
      proposal = await this.prisma.aiActionProposal.create({
        data: {
          module: 'PERFORMANCE',
          actionType: 'PERFORMANCE_360_SUMMARY',
          targetName: targetUser.fullName,
          targetEmail: targetUser.email,
          department,
          title: `Tổng hợp 360° (${ratingBand}) & Kế hoạch cải thiện kỳ ${period} — ${targetUser.fullName}`,
          aiSummary: summary.executiveSummary,
          kbCitations: kb.citations as any,
          draftSubject: summary.draftSubject,
          draftBody: summary.draftBody,
          payload: {
            event: 'single_360_feedback_reminder',
            period,
            weightedScorePercent,
            ratingBand,
            recipient: {
              id: targetUser.id,
              userId: targetUser.id,
              name: targetUser.fullName,
              email: targetUser.email,
              department,
              period,
              completed: false,
              magicLink,
            },
          },
          webhookPath: '/webhook/feedback-reminder',
          status: 'PENDING_APPROVAL',
        },
      });
    }

    return {
      status: 'success',
      semiAutomaticMode: true,
      model: llmResult.model,
      usedLocalLlm: llmResult.usedLocalLlm,
      period,
      target: {
        userId: targetUser?.id || null,
        fullName: employeeName,
        email: employeeEmail,
        department,
      },
      metrics: {
        kpiCount: kpis.length,
        feedbackCount: feedbacks.length,
        kpiAveragePercent,
        feedbackAverageScore,
        weightedScorePercent,
        ratingBand,
      },
      kbCitations: kb.citations,
      summary,
      proposal,
      message: proposal
        ? 'Trợ Lý UpCareer đã tổng hợp đánh giá 360°, đề xuất kế hoạch cải thiện và tạo bản nháp trong Cổng Duyệt Bán Tự Động!'
        : 'Trợ Lý UpCareer đã hoàn tất tổng hợp hiệu suất 360° toàn đơn vị!',
    };
  }

  /**
   * POST /performance/ai-reminder-proposal
   * Soạn bản nháp nhắc nộp Magic Link 360° (cá nhân hoặc toàn bộ nhân sự chưa nộp) đưa qua Cổng Duyệt Bán Tự Động trước khi gọi WF_09.
   */
  async createReminderProposal(dto: { userId?: string; period?: string }) {
    const period = (dto.period || '2026-Q4').trim();
    const employees = await this.getEmployeesForReview(period);
    const pendingList = dto.userId
      ? employees.filter((e) => e.userId === dto.userId)
      : employees.filter((e) => !e.completed);

    if (pendingList.length === 0) {
      throw new BadRequestException(
        'Không có nhân sự nào cần gửi nhắc nhở đánh giá 360° trong kỳ này.',
      );
    }

    const kb = await this.aiService.retrieveContext(
      'ngày 25 hàng tháng magic link hạn 5 ngày làm việc đánh giá 360 độ',
      'HR',
      'PERFORMANCE',
      2,
    );

    const primary = pendingList[0];
    const isBulk = pendingList.length > 1;

    const prompt = buildPerformanceReminderPrompt({
      employeeName: isBulk
        ? `${pendingList.length} nhân sự chưa nộp (${primary.name}...)`
        : primary.name,
      employeeEmail: primary.email,
      department: isBulk ? 'Toàn công ty' : primary.dept,
      period,
      magicLink: primary.magicLink,
      kbContext: kb.contextBlock,
    });

    const fallback = () => ({
      aiSummary: isBulk
        ? `Còn ${pendingList.length} nhân sự chưa hoàn tất đánh giá 360° kỳ ${period}. Đối chiếu Quy chế Đánh giá Hiệu suất, đề xuất phát Magic Link nhắc nhở sau khi HR phê duyệt.`
        : `Nhân sự ${primary.name} (${primary.dept}) chưa hoàn tất đánh giá 360° kỳ ${period}. Bản nháp thư nhắc kèm Magic Link cá nhân đã sẵn sàng chờ HR duyệt.`,
      draftSubject: `[UpCareer 360°] Nhắc hoàn thành biểu mẫu đánh giá hiệu suất kỳ ${period}`,
      draftBody: isBulk
        ? `Xin chào Anh/Chị, kỳ đánh giá hiệu suất 360° (${period}) đang đến hạn hoàn thành trong vòng 05 ngày làm việc. Vui lòng truy cập đường dẫn định danh cá nhân (Magic Link) đính kèm để hoàn tất tự đánh giá và góp ý đồng nghiệp đúng hạn.`
        : `Xin chào ${primary.name}, kỳ đánh giá hiệu suất 360° (${period}) đang mở và có hạn nộp trong 05 ngày làm việc. Vui lòng truy cập đường dẫn định danh cá nhân của bạn để hoàn tất biểu mẫu đánh giá 360° đúng tiến độ.`,
    });

    const llmResult = await invokeLocalLlmJson(
      prompt.systemPrompt,
      prompt.userPrompt,
      fallback,
    );

    const proposal = await this.prisma.aiActionProposal.create({
      data: {
        module: 'PERFORMANCE',
        actionType: isBulk
          ? 'BULK_360_REMINDER'
          : 'SINGLE_360_REMINDER',
        targetName: isBulk
          ? `${pendingList.length} nhân sự chưa nộp kỳ ${period}`
          : primary.name,
        targetEmail: isBulk
          ? pendingList.map((p) => p.email).slice(0, 3).join(', ')
          : primary.email,
        department: isBulk ? 'Toàn công ty' : primary.dept,
        title: isBulk
          ? `Gửi nhắc nhở Magic Link 360° tới ${pendingList.length} nhân sự kỳ ${period}`
          : `Nhắc nộp đánh giá 360° kỳ ${period} cho ${primary.name}`,
        aiSummary: llmResult.data.aiSummary,
        kbCitations: kb.citations as any,
        draftSubject: llmResult.data.draftSubject,
        draftBody: llmResult.data.draftBody,
        payload: isBulk
          ? {
              event: 'monthly_360_feedback_reminder',
              period,
              totalPending: pendingList.length,
              recipients: pendingList.map((emp) => ({
                id: emp.userId,
                userId: emp.userId,
                name: emp.name,
                email: emp.email,
                department: emp.dept,
                period,
                completed: false,
                magicLink: emp.magicLink,
              })),
            }
          : {
              event: 'single_360_feedback_reminder',
              period,
              recipient: {
                id: primary.userId,
                userId: primary.userId,
                name: primary.name,
                email: primary.email,
                department: primary.dept,
                period,
                completed: false,
                magicLink: primary.magicLink,
              },
            },
        webhookPath: '/webhook/feedback-reminder',
        status: 'PENDING_APPROVAL',
      },
    });

    return {
      status: 'success',
      semiAutomaticMode: true,
      model: llmResult.model,
      pendingCount: pendingList.length,
      proposal,
      message: `Trợ Lý UpCareer đã soạn nháp thư nhắc đánh giá 360° cho ${pendingList.length} nhân sự. Vui lòng kiểm tra và bấm "Duyệt & Gửi Email" trong Cổng Duyệt Đề Xuất!`,
    };
  }
}
