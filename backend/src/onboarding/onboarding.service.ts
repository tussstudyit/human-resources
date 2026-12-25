import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { AiService } from '../ai/ai.service.js';
import {
  buildOnboardingCheckinPrompt,
  buildOnboardingPlanPrompt,
  invokeLocalLlmJson,
  syncSeedKnowledgeCorpus,
} from '../ai/prompts/index.js';

export interface OnboardingTaskDto {
  userId?: string;
  title: string;
  description?: string;
  dueDate?: string | null;
}

export interface UpdateOnboardingTaskDto {
  title?: string;
  description?: string | null;
  dueDate?: string | null;
  isCompleted?: boolean;
}

export interface OnboardingAiPlanDto {
  userId?: string;
  employeeName?: string;
  employeeEmail?: string;
  roleTitle?: string;
  department?: string;
  startDate?: string;
}

export interface GeneratedOnboardingPlan {
  summary: string;
  milestones30Days: string[];
  tasks: Array<{
    title: string;
    description: string;
    category: string;
    dueDaysFromNow: number;
  }>;
  draftSubject: string;
  draftBody: string;
}

@Injectable()
export class OnboardingService implements OnModuleInit {
  private readonly logger = new Logger(OnboardingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly aiService: AiService,
  ) {}

  async onModuleInit() {
    if (process.env.VITEST) return;
    // Đợi AiService.bootstrapKnowledgeBase hoàn tất trên DB mới, chỉ đồng bộ bổ sung nếu DB cũ thiếu tài liệu/FAQ
    setTimeout(() => {
      syncSeedKnowledgeCorpus(this.prisma, () => this.aiService.reindexAll()).catch(
        (err) => {
          this.logger.warn(
            `Đồng bộ bộ tri thức mở rộng gặp cảnh báo: ${err?.message || err}`,
          );
        },
      );
    }, 5000);
  }

  private computeSummary(tasks: Array<{ isCompleted: boolean }>) {
    const total = tasks.length;
    const completed = tasks.filter((t) => t.isCompleted).length;
    const pending = total - completed;
    const progressPercent = total > 0 ? Math.round((completed / total) * 100) : 0;
    return {
      total,
      completed,
      pending,
      progressPercent,
      isBelowThreshold: total > 0 ? progressPercent < 50 : true,
    };
  }

  async getUserTasks(userId: string) {
    return this.prisma.onboardingTask.findMany({
      where: { userId },
      orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }],
    });
  }

  async getUserTasksWithProgress(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        fullName: true,
        email: true,
        role: true,
        department: { select: { name: true } },
      },
    });
    if (!user) {
      throw new NotFoundException('Không tìm thấy nhân sự trong hệ thống');
    }

    const tasks = await this.getUserTasks(userId);
    const summary = this.computeSummary(tasks);

    const latestProvisionProposal = await this.prisma.aiActionProposal.findFirst({
      where: {
        module: 'ONBOARDING',
        actionType: { in: ['IT_PROVISIONING', 'ONBOARDING_30DAY_PLAN'] },
        targetEmail: user.email,
        status: 'APPROVED_EXECUTED',
      },
      orderBy: { reviewedAt: 'desc' },
    });

    const pendingProvisionProposal = !latestProvisionProposal
      ? await this.prisma.aiActionProposal.findFirst({
          where: {
            module: 'ONBOARDING',
            actionType: { in: ['IT_PROVISIONING', 'ONBOARDING_30DAY_PLAN'] },
            targetEmail: user.email,
            status: 'PENDING_APPROVAL',
          },
          orderBy: { createdAt: 'desc' },
        })
      : null;

    return {
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        department: user.department?.name || 'Khối Kỹ thuật & Sản phẩm',
      },
      tasks,
      summary,
      itProvisioningStatus: latestProvisionProposal
        ? {
            provisioned: true,
            pendingApproval: false,
            approvedBy: latestProvisionProposal.reviewedBy,
            approvedAt: latestProvisionProposal.reviewedAt,
            executionResult: latestProvisionProposal.executionResult,
          }
        : {
            provisioned: false,
            pendingApproval: Boolean(pendingProvisionProposal),
            approvedBy: null,
            approvedAt: null,
            executionResult: null,
          },
    };
  }

  async getTeamOverview() {
    const users = await this.prisma.user.findMany({
      where: { isActive: true },
      include: {
        department: { select: { name: true } },
        onboardingTasks: {
          orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }],
        },
      },
      orderBy: { fullName: 'asc' },
    });

    const employees = users.map((u) => {
      const summary = this.computeSummary(u.onboardingTasks);
      return {
        userId: u.id,
        fullName: u.fullName,
        email: u.email,
        role: u.role,
        department: u.department?.name || 'Khối Kỹ thuật & Sản phẩm',
        ...summary,
        pendingTasks: u.onboardingTasks
          .filter((t) => !t.isCompleted)
          .map((t) => t.title),
        tasks: u.onboardingTasks,
      };
    });

    const totalEmployees = employees.length;
    const withTasks = employees.filter((e) => e.total > 0);
    const avgProgressPercent =
      withTasks.length > 0
        ? Math.round(
            withTasks.reduce((acc, e) => acc + e.progressPercent, 0) /
              withTasks.length,
          )
        : 0;
    const belowThresholdCount = employees.filter(
      (e) => e.total > 0 && e.progressPercent < 50,
    ).length;

    return {
      stats: {
        totalEmployees,
        employeesWithPlan: withTasks.length,
        avgProgressPercent,
        belowThresholdCount,
      },
      employees,
    };
  }

  async seedDefaultTasks(userId: string) {
    const existingCount = await this.prisma.onboardingTask.count({
      where: { userId },
    });
    if (existingCount > 0) {
      return this.getUserTasksWithProgress(userId);
    }

    const now = Date.now();
    const dayMs = 86_400_000;
    const defaultTasks = [
      {
        userId,
        title: 'Hoàn thiện hồ sơ nhân sự & thông tin cá nhân',
        description:
          'Cập nhật CCCD, tài khoản ngân hàng nhận lương và thông tin liên hệ khẩn cấp trên hệ thống.',
        dueDate: new Date(now + 2 * dayMs),
      },
      {
        userId,
        title: 'Nhận tài khoản công ty (Email, Jira, Slack, GitHub)',
        description:
          'Xác nhận kích hoạt Email doanh nghiệp (@upcareer.vn), kênh Slack (#tech-team), Jira và GitHub nội bộ.',
        dueDate: new Date(now + 2 * dayMs),
      },
      {
        userId,
        title: 'Tham gia buổi định hướng văn hóa & quy chế thử việc 60 ngày',
        description:
          'Gặp gỡ HR Mentor, nắm rõ quy định làm việc, phúc lợi và các mốc đánh giá 30–60 ngày.',
        dueDate: new Date(now + 3 * dayMs),
      },
      {
        userId,
        title: 'Thiết lập bảo mật 2FA, SSH Key và VPN nội bộ',
        description:
          'Kích hoạt xác thực 2 lớp trên toàn bộ công cụ công việc, cài đặt SSH key và kết nối VPN công ty.',
        dueDate: new Date(now + 5 * dayMs),
      },
    ];

    await this.prisma.onboardingTask.createMany({ data: defaultTasks });
    return this.getUserTasksWithProgress(userId);
  }

  async createTask(
    actor: { id: string; role: string },
    dto: OnboardingTaskDto,
  ) {
    const isHr = actor.role === 'HR' || actor.role === 'MANAGER';
    if (!isHr) {
      throw new ForbiddenException(
        'Chỉ Quản trị HR hoặc Quản lý mới có quyền tạo nhiệm vụ hội nhập',
      );
    }
    if (!dto.title?.trim()) {
      throw new BadRequestException('Tiêu đề nhiệm vụ hội nhập là bắt buộc');
    }
    const targetUserId = dto.userId || actor.id;

    const targetUser = await this.prisma.user.findUnique({
      where: { id: targetUserId },
      select: { id: true },
    });
    if (!targetUser) {
      throw new NotFoundException('Không tìm thấy nhân sự để giao nhiệm vụ');
    }

    let parsedDueDate: Date | null = null;
    if (dto.dueDate) {
      parsedDueDate = new Date(dto.dueDate);
      if (Number.isNaN(parsedDueDate.getTime())) {
        throw new BadRequestException('Ngày hạn hoàn thành không hợp lệ');
      }
    }

    const created = await this.prisma.onboardingTask.create({
      data: {
        userId: targetUserId,
        title: dto.title.trim(),
        description: dto.description?.trim() || null,
        dueDate: parsedDueDate,
      },
    });

    const tasks = await this.getUserTasks(targetUserId);
    return {
      task: created,
      summary: this.computeSummary(tasks),
    };
  }

  async updateTask(
    taskId: string,
    actor: { id: string; role: string },
    dto: UpdateOnboardingTaskDto,
  ) {
    const isHr = actor.role === 'HR' || actor.role === 'MANAGER';
    if (!isHr) {
      throw new ForbiddenException(
        'Nhân viên chỉ được đánh dấu hoàn thành, không có quyền chỉnh sửa nội dung nhiệm vụ hội nhập',
      );
    }
    const existing = await this.prisma.onboardingTask.findUnique({
      where: { id: taskId },
    });
    if (!existing) {
      throw new NotFoundException('Không tìm thấy nhiệm vụ hội nhập');
    }

    if (dto.title !== undefined && !dto.title.trim()) {
      throw new BadRequestException('Tiêu đề nhiệm vụ hội nhập không được để trống');
    }
    let parsedDueDate: Date | null | undefined = undefined;
    if (dto.dueDate !== undefined) {
      if (dto.dueDate) {
        parsedDueDate = new Date(dto.dueDate);
        if (Number.isNaN(parsedDueDate.getTime())) {
          throw new BadRequestException('Ngày hạn hoàn thành không hợp lệ');
        }
      } else {
        parsedDueDate = null;
      }
    }

    const updated = await this.prisma.onboardingTask.update({
      where: { id: taskId },
      data: {
        ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
        ...(dto.description !== undefined
          ? { description: dto.description?.trim() || null }
          : {}),
        ...(parsedDueDate !== undefined ? { dueDate: parsedDueDate } : {}),
        ...(dto.isCompleted !== undefined
          ? { isCompleted: Boolean(dto.isCompleted) }
          : {}),
      },
    });

    const tasks = await this.getUserTasks(existing.userId);
    return {
      task: updated,
      summary: this.computeSummary(tasks),
    };
  }

  async deleteTask(taskId: string, actor: { id: string; role: string }) {
    const isHr = actor.role === 'HR' || actor.role === 'MANAGER';
    if (!isHr) {
      throw new ForbiddenException(
        'Chỉ Quản trị HR hoặc Quản lý mới có quyền xóa nhiệm vụ hội nhập',
      );
    }
    const existing = await this.prisma.onboardingTask.findUnique({
      where: { id: taskId },
    });
    if (!existing) {
      throw new NotFoundException('Không tìm thấy nhiệm vụ hội nhập');
    }

    await this.prisma.onboardingTask.delete({ where: { id: taskId } });
    const tasks = await this.getUserTasks(existing.userId);
    return {
      deleted: true,
      id: taskId,
      summary: this.computeSummary(tasks),
    };
  }

  async toggleTaskStatus(
    taskId: string,
    actor: { id: string; role: string },
  ) {
    const existing = await this.prisma.onboardingTask.findUnique({
      where: { id: taskId },
      include: {
        user: {
          include: { department: { select: { name: true } } },
        },
      },
    });
    if (!existing) {
      throw new NotFoundException('Không tìm thấy nhiệm vụ hội nhập');
    }
    const isHr = actor.role === 'HR' || actor.role === 'MANAGER';
    if (!isHr && existing.userId !== actor.id) {
      throw new ForbiddenException('Bạn không có quyền cập nhật nhiệm vụ này');
    }

    const updatedTask = await this.prisma.onboardingTask.update({
      where: { id: taskId },
      data: { isCompleted: !existing.isCompleted },
      include: {
        user: {
          include: { department: { select: { name: true } } },
        },
      },
    });

    // Bán tự động: khi tick hoàn thành mục "Nhận tài khoản", tạo đề xuất chờ HR duyệt trước khi gọi WF_07
    // Chặn tạo trùng nếu đã có đề xuất đang chờ duyệt hoặc đã được HR duyệt & cấp phát trước đó
    let proposalCreated: any = null;
    if (
      updatedTask.isCompleted &&
      updatedTask.title.toLowerCase().includes('nhận tài khoản')
    ) {
      const existingProposal = await this.prisma.aiActionProposal.findFirst({
        where: {
          module: 'ONBOARDING',
          actionType: { in: ['IT_PROVISIONING', 'ONBOARDING_30DAY_PLAN'] },
          targetEmail: updatedTask.user.email,
          status: { in: ['PENDING_APPROVAL', 'APPROVED_EXECUTED'] },
        },
      });
      if (!existingProposal) {
        const kb = await this.aiService.retrieveContext(
          'cấp phát tài khoản IT email doanh nghiệp Slack Jira GitHub onboarding',
          'HR',
          'ONBOARDING',
          2,
        );
        const deptName =
          updatedTask.user.department?.name || 'Tech';
        proposalCreated = await this.prisma.aiActionProposal.create({
          data: {
            module: 'ONBOARDING',
            actionType: 'IT_PROVISIONING',
            targetName: updatedTask.user.fullName,
            targetEmail: updatedTask.user.email,
            department: deptName,
            title: `Cấp phát bộ tài khoản IT cho ${updatedTask.user.fullName}`,
            aiSummary: `Nhân sự ${updatedTask.user.fullName} vừa xác nhận hoàn thành mục "${updatedTask.title}". Đối chiếu Cẩm nang Hội nhập, đề xuất kích hoạt mã nhân viên, Email doanh nghiệp, Slack, Jira & GitHub — chờ HR phê duyệt trước khi gửi thông tin đăng nhập.`,
            kbCitations: kb.citations as any,
            draftSubject: `[UpCareer Onboarding] Hoàn tất cấp phát tài khoản công việc cho ${updatedTask.user.fullName}`,
            draftBody: `Xin chào ${updatedTask.user.fullName}, Phòng Nhân sự và IT đã hoàn tất phê duyệt bộ tài khoản làm việc (Email công ty, Slack, Jira, GitHub) cho bạn. Vui lòng kiểm tra thông tin đăng nhập và bật xác thực 2 lớp (2FA) theo Cẩm nang Hội nhập.`,
            payload: {
              taskId: updatedTask.id,
              userId: updatedTask.userId,
              userEmail: updatedTask.user.email,
              fullName: updatedTask.user.fullName,
              department: deptName,
              role: updatedTask.user.role,
              completedAt: new Date().toISOString(),
            },
            webhookPath: '/webhook/it-provisioning',
            status: 'PENDING_APPROVAL',
          },
        });
      }
    }

    const tasks = await this.getUserTasks(updatedTask.userId);
    return {
      task: updatedTask,
      summary: this.computeSummary(tasks),
      proposalCreated,
    };
  }

  /**
   * POST /onboarding/ai-plan
   * Gọi Local LLM + LangChain RAG (KB-ONBOARD-01, KB-ONBOARDING-02) tạo lộ trình hội nhập 30 ngày
   * theo vị trí trúng tuyển và đưa vào Cổng Duyệt Bán Tự Động (AiActionProposal) trước khi giao việc & chạy WF_07.
   */
  async generateAiOnboardingPlan(
    actor: { id: string; role: string; email?: string; fullName?: string },
    dto: OnboardingAiPlanDto,
  ) {
    const isHr = actor.role === 'HR' || actor.role === 'MANAGER';
    if (!isHr) {
      throw new ForbiddenException(
        'Chỉ Quản trị HR hoặc Quản lý mới có quyền khởi tạo lộ trình hội nhập 30 ngày',
      );
    }
    let targetUser = null;
    if (dto.userId) {
      targetUser = await this.prisma.user.findUnique({
        where: { id: dto.userId },
        include: { department: { select: { name: true } } },
      });
    } else if (dto.employeeEmail) {
      targetUser = await this.prisma.user.findUnique({
        where: { email: dto.employeeEmail.trim() },
        include: { department: { select: { name: true } } },
      });
    } else if (actor.role === 'EMPLOYEE') {
      targetUser = await this.prisma.user.findUnique({
        where: { id: actor.id },
        include: { department: { select: { name: true } } },
      });
    }

    const employeeName =
      dto.employeeName?.trim() || targetUser?.fullName || actor.fullName || 'Nhân sự mới';
    const employeeEmail =
      dto.employeeEmail?.trim() || targetUser?.email || actor.email || '';
    if (!employeeEmail) {
      throw new BadRequestException('Cần chọn nhân sự hoặc nhập Email nhân sự mới');
    }

    const department =
      dto.department?.trim() ||
      targetUser?.department?.name ||
      'Tech';
    const roleTitle = dto.roleTitle?.trim() || 'Kỹ sư Phần mềm (Fullstack)';
    const startDate =
      dto.startDate?.trim() || new Date().toISOString().split('T')[0];

    const kb = await this.aiService.retrieveContext(
      `lộ trình hội nhập 30 ngày thử việc 60 ngày cấp phát tài khoản IT onboarding ${roleTitle}`,
      'HR',
      'ONBOARDING',
      3,
    );

    const fallbackPlan = (): GeneratedOnboardingPlan => ({
      summary: `Lộ trình hội nhập 30 ngày cho ${employeeName} ở vị trí ${roleTitle} (${department}), bám sát Cẩm nang Hội nhập tuần đầu và mốc đánh giá thử việc giữa kỳ ngày 30.`,
      milestones30Days: [
        'Tuần 1 (Ngày 1–5): Hoàn thiện hồ sơ nhân sự, kích hoạt bộ tài khoản IT, thiết lập 2FA/VPN và gặp gỡ HR Mentor.',
        'Tuần 2 (Ngày 6–14): Nắm vững kiến trúc sản phẩm, quy trình Git/Code Review và hoàn thành đầu việc thử thách đầu tiên cùng Buddy.',
        'Tuần 3–4 (Ngày 15–30): Độc lập xử lý tác vụ Sprint, tham gia review chéo và hoàn tất buổi đánh giá giữa kỳ thử việc ngày 30.',
      ],
      tasks: [
        {
          title: 'Hoàn thiện hồ sơ nhân sự & tài khoản nhận lương',
          description:
            'Bổ sung CCCD, thông tin ngân hàng và người liên hệ khẩn cấp theo Cẩm nang Hội nhập.',
          category: 'Hành chính',
          dueDaysFromNow: 2,
        },
        {
          title: 'Nhận tài khoản công ty (Email, Jira, Slack, GitHub)',
          description:
            'Xác nhận bộ tài khoản làm việc nội bộ và tham gia kênh #tech-team, #mentor-onboarding.',
          category: 'IT Provisioning',
          dueDaysFromNow: 2,
        },
        {
          title: 'Cài đặt bảo mật 2FA, SSH Key & VPN nội bộ',
          description:
            'Hoàn tất bảo mật thiết bị theo Quy định An toàn Thông tin và kết nối môi trường làm việc.',
          category: 'Bảo mật',
          dueDaysFromNow: 4,
        },
        {
          title: `Hoàn thành tác vụ chuyên môn đầu tiên (${roleTitle})`,
          description:
            'Nghiên cứu tài liệu kiến trúc cùng Buddy, mở Pull Request đầu tiên và qua vòng Code Review.',
          category: 'Chuyên môn',
          dueDaysFromNow: 14,
        },
        {
          title: 'Đánh giá cột mốc thử việc ngày 30 cùng Quản lý & HR Mentor',
          description:
            'Trao đổi 1-on-1 về tiến độ hòa nhập, ghi nhận phản hồi và thống nhất mục tiêu tháng thứ hai.',
          category: 'Đào tạo',
          dueDaysFromNow: 30,
        },
      ],
      draftSubject: `[UpCareer Onboarding] Chào mừng ${employeeName} — Lộ trình hội nhập 30 ngày & Cấp tài khoản IT`,
      draftBody: `Xin chào ${employeeName}, chào mừng bạn gia nhập đội ngũ UpCareer ở vị trí ${roleTitle} (${department}). Phòng Nhân sự đã chuẩn bị lộ trình hội nhập 30 ngày cùng đề xuất cấp phát bộ tài khoản công việc (Email, Slack, Jira, GitHub). HR Mentor sẽ đồng hành cùng bạn trong tuần đầu và kiểm tra tiến độ vào ngày thứ 3.`,
    });

    const prompt = buildOnboardingPlanPrompt({
      employeeName,
      employeeEmail,
      roleTitle,
      department,
      startDate,
      kbContext: kb.contextBlock,
    });

    const llmResult = await invokeLocalLlmJson<GeneratedOnboardingPlan>(
      prompt.systemPrompt,
      prompt.userPrompt,
      fallbackPlan,
      (parsed, fb) => ({
        summary:
          typeof parsed.summary === 'string' && parsed.summary.trim()
            ? parsed.summary.trim()
            : fb.summary,
        milestones30Days:
          Array.isArray(parsed.milestones30Days) && parsed.milestones30Days.length > 0
            ? parsed.milestones30Days.map((m) => String(m).trim()).filter(Boolean)
            : fb.milestones30Days,
        tasks:
          Array.isArray(parsed.tasks) && parsed.tasks.length >= 3
            ? parsed.tasks.slice(0, 6).map((t: any, idx: number) => ({
                title: String(t?.title || `Nhiệm vụ hội nhập #${idx + 1}`).trim(),
                description: String(t?.description || '').trim(),
                category: String(t?.category || 'Hội nhập').trim(),
                dueDaysFromNow:
                  Number(t?.dueDaysFromNow) > 0
                    ? Math.min(60, Math.round(Number(t.dueDaysFromNow)))
                    : (idx + 1) * 5,
              }))
            : fb.tasks,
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

    const plan = llmResult.data;

    const proposal = await this.prisma.aiActionProposal.create({
      data: {
        module: 'ONBOARDING',
        actionType: 'ONBOARDING_30DAY_PLAN',
        targetName: employeeName,
        targetEmail: employeeEmail,
        department,
        title: `Lộ trình hội nhập 30 ngày (${roleTitle}) & Cấp tài khoản IT cho ${employeeName}`,
        aiSummary: plan.summary,
        kbCitations: kb.citations as any,
        draftSubject: plan.draftSubject,
        draftBody: plan.draftBody,
        payload: {
          userId: targetUser?.id || null,
          userEmail: employeeEmail,
          fullName: employeeName,
          department,
          role: targetUser?.role || 'EMPLOYEE',
          roleTitle,
          startDate,
          milestones30Days: plan.milestones30Days,
          tasks: plan.tasks,
          tasksApplied: false,
        },
        webhookPath: '/webhook/it-provisioning',
        status: 'PENDING_APPROVAL',
      },
    });

    return {
      status: 'success',
      semiAutomaticMode: true,
      model: llmResult.model,
      usedLocalLlm: llmResult.usedLocalLlm,
      kbCitations: kb.citations,
      plan,
      proposal,
      message:
        'Trợ Lý UpCareer đã tạo Lộ trình Hội nhập 30 ngày từ Kho tri thức và đưa vào Cổng Duyệt Bán Tự Động. HR vui lòng kiểm tra, bấm giao việc và duyệt cấp tài khoản IT!',
    };
  }

  /**
   * POST /onboarding/proposals/:proposalId/apply-tasks
   * HR duyệt và ghi trực tiếp danh sách nhiệm vụ 30 ngày từ bản đề xuất AI vào bảng onboarding_tasks (PostgreSQL).
   */
  async applyProposalTasks(proposalId: string) {
    const proposal = await this.prisma.aiActionProposal.findUnique({
      where: { id: proposalId },
    });
    if (!proposal || proposal.module !== 'ONBOARDING') {
      throw new NotFoundException('Không tìm thấy đề xuất lộ trình hội nhập');
    }
    if (proposal.status === 'REJECTED') {
      throw new BadRequestException(
        'Không thể giao nhiệm vụ từ đề xuất đã bị HR từ chối',
      );
    }

    const payload = (proposal.payload || {}) as Record<string, any>;
    const rawTasks = Array.isArray(payload.tasks) ? payload.tasks : [];
    if (rawTasks.length === 0) {
      throw new BadRequestException('Đề xuất này không chứa danh sách nhiệm vụ để giao');
    }

    let userId: string | null = payload.userId || null;
    if (!userId && proposal.targetEmail) {
      const matched = await this.prisma.user.findUnique({
        where: { email: proposal.targetEmail },
        select: { id: true },
      });
      userId = matched?.id || null;
    }
    if (!userId) {
      throw new NotFoundException(
        `Chưa có tài khoản nội bộ khớp email ${proposal.targetEmail} trong bảng users`,
      );
    }

    const existingTasks = await this.getUserTasks(userId);
    const existingTitles = new Set(
      existingTasks.map((t) => t.title.trim().toLowerCase()),
    );

    const startTime = payload.startDate
      ? new Date(payload.startDate).getTime() || Date.now()
      : Date.now();
    const dayMs = 86_400_000;

    const toCreate = rawTasks
      .filter(
        (t: any) =>
          t?.title && !existingTitles.has(String(t.title).trim().toLowerCase()),
      )
      .map((t: any) => ({
        userId: userId as string,
        title: String(t.title).trim(),
        description: t.description
          ? `[${t.category || 'Hội nhập'}] ${String(t.description).trim()}`
          : null,
        dueDate: new Date(
          startTime + Math.max(1, Number(t.dueDaysFromNow || 7)) * dayMs,
        ),
      }));

    if (toCreate.length > 0) {
      await this.prisma.onboardingTask.createMany({ data: toCreate });
    }

    await this.prisma.aiActionProposal.update({
      where: { id: proposalId },
      data: {
        payload: {
          ...payload,
          userId,
          tasksApplied: true,
          tasksAppliedAt: new Date().toISOString(),
          tasksInsertedCount: toCreate.length,
        },
      },
    });

    const refreshed = await this.getUserTasksWithProgress(userId);
    return {
      status: 'success',
      insertedCount: toCreate.length,
      ...refreshed,
      message:
        toCreate.length > 0
          ? `Đã giao thành công ${toCreate.length} nhiệm vụ hội nhập 30 ngày vào cơ sở dữ liệu cho ${proposal.targetName}!`
          : 'Toàn bộ nhiệm vụ trong lộ trình này đã tồn tại trong danh sách của nhân sự.',
    };
  }

  /**
   * POST /onboarding/checkin-proposal
   * Rà soát tiến độ tuần đầu từ PostgreSQL, gọi Local LLM soạn thư nhắc tiến độ và đưa vào Cổng Duyệt Bán Tự Động trước khi gọi WF_08.
   */
  async createCheckinProposal(dto: { userId?: string; mentorEmail?: string }) {
    if (!dto.userId) {
      throw new BadRequestException('Cần chọn nhân sự để rà soát tiến độ tuần đầu');
    }
    const detail = await this.getUserTasksWithProgress(dto.userId);
    const pendingTasks = detail.tasks
      .filter((t) => !t.isCompleted)
      .map((t) => t.title);

    const kb = await this.aiService.retrieveContext(
      'kiểm tra tiến độ ngày thứ 3 dưới 50% HR Mentor hỗ trợ onboarding',
      'HR',
      'ONBOARDING',
      2,
    );

    const prompt = buildOnboardingCheckinPrompt({
      employeeName: detail.user.fullName,
      employeeEmail: detail.user.email,
      department: detail.user.department,
      completedCount: detail.summary.completed,
      totalTasks: detail.summary.total,
      progressPercent: detail.summary.progressPercent,
      pendingTasks,
      kbContext: kb.contextBlock,
    });

    const fallback = () => ({
      aiSummary: detail.summary.isBelowThreshold
        ? `Tiến độ hội nhập của ${detail.user.fullName} hiện đạt ${detail.summary.progressPercent}% (${detail.summary.completed}/${detail.summary.total} việc — dưới ngưỡng 50% theo Cẩm nang Hội nhập). Đề xuất gửi thông báo tới HR Mentor và nhân sự để hỗ trợ kịp thời.`
        : `Tiến độ hội nhập của ${detail.user.fullName} đạt ${detail.summary.progressPercent}% (${detail.summary.completed}/${detail.summary.total} việc — đạt chuẩn). Đề xuất gửi thư ghi nhận và nhắc hoàn tất các mục còn lại.`,
      draftSubject: `[UpCareer Onboarding] Rà soát tiến độ tuần đầu (${detail.summary.progressPercent}%) — ${detail.user.fullName}`,
      draftBody: `Xin chào ${detail.user.fullName}, hệ thống ghi nhận tiến độ hội nhập của bạn hiện đạt ${detail.summary.progressPercent}% (${detail.summary.completed}/${detail.summary.total} nhiệm vụ). ${
        pendingTasks.length > 0
          ? `Các mục còn lại cần hoàn tất: ${pendingTasks.slice(0, 3).join(', ')}. `
          : ''
      }HR Mentor luôn sẵn sàng hỗ trợ nếu bạn gặp bất kỳ vướng mắc nào trong tuần đầu tiên.`,
    });

    const llmResult = await invokeLocalLlmJson(
      prompt.systemPrompt,
      prompt.userPrompt,
      fallback,
    );

    const proposal = await this.prisma.aiActionProposal.create({
      data: {
        module: 'ONBOARDING',
        actionType: 'FIRST_WEEK_CHECKIN',
        targetName: detail.user.fullName,
        targetEmail: detail.user.email,
        department: detail.user.department,
        title: `Rà soát tiến độ hội nhập (${detail.summary.progressPercent}%) cho ${detail.user.fullName}`,
        aiSummary: llmResult.data.aiSummary,
        kbCitations: kb.citations as any,
        draftSubject: llmResult.data.draftSubject,
        draftBody: llmResult.data.draftBody,
        payload: {
          userId: detail.user.id,
          employeeName: detail.user.fullName,
          employeeEmail: detail.user.email,
          mentorEmail: dto.mentorEmail?.trim() || '',
          totalTasks: detail.summary.total,
          completedTasks: detail.summary.completed,
          progressPercent: detail.summary.progressPercent,
          pendingTasks,
        },
        webhookPath: '/webhook/first-week-checkin',
        status: 'PENDING_APPROVAL',
      },
    });

    return {
      status: 'success',
      semiAutomaticMode: true,
      model: llmResult.model,
      proposal,
      message:
        'Đã tạo bản đề xuất nhắc tiến độ hội nhập tuần đầu trong Cổng Duyệt Bán Tự Động. HR vui lòng rà soát trước khi gửi!',
    };
  }
}
