import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { AiService, ViewerRole } from '../ai/ai.service.js';
import {
  buildTrainingSkillGapPrompt,
  invokeLocalLlmJson,
} from '../ai/prompts/index.js';

export interface GeneratedTrainingRoadmap {
  overallSummary: string;
  roiInsight: string;
  recommendedRoadmap: Array<{
    skillName: string;
    priority: 'HIGH' | 'MEDIUM';
    recommendedCourse: string;
    estimatedHours: number;
    rationale: string;
    studyAllowance: string;
  }>;
  draftSubject: string;
  draftBody: string;
}

@Injectable()
export class TrainingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly aiService: AiService,
  ) {}

  private isHrOrManager(role?: string) {
    return role === 'HR' || role === 'MANAGER';
  }

  private clampLevel(value: number | undefined, fallback: number): number {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(5, Math.max(1, Math.round(n)));
  }

  private recommendCourseForSkill(skillName: string): {
    course: string;
    url: string;
  } {
    const lower = skillName.toLowerCase();
    if (lower.includes('aws') || lower.includes('cloud') || lower.includes('devops') || lower.includes('kubernetes')) {
      return {
        course: 'AWS Solutions Architect & Kubernetes Production DevOps',
        url: 'https://www.udemy.com/',
      };
    }
    if (lower.includes('ai') || lower.includes('rag') || lower.includes('llm') || lower.includes('tự động')) {
      return {
        course: 'Ứng dụng AI & Tự động hóa Quy trình Doanh nghiệp',
        url: 'https://www.coursera.org/',
      };
    }
    if (lower.includes('next') || lower.includes('nest') || lower.includes('micro') || lower.includes('hệ thống')) {
      return {
        course: 'Kiến trúc Hệ thống Phân tán & Microservices Hiệu năng cao',
        url: 'https://www.coursera.org/',
      };
    }
    if (lower.includes('react') || lower.includes('type') || lower.includes('frontend')) {
      return {
        course: 'React & TypeScript Clean Architecture cho Enterprise',
        url: 'https://www.coursera.org/',
      };
    }
    return {
      course: `Chuyên đề Nâng cao Năng lực: ${skillName}`,
      url: 'https://www.coursera.org/',
    };
  }

  // ===================== EMPLOYEE SKILLS CRUD =====================

  async listSkills(actor: { id: string; role: string }, userId?: string) {
    const isHr = this.isHrOrManager(actor.role);
    const where: any = {};
    if (!isHr) {
      where.userId = actor.id;
    } else if (userId) {
      where.userId = userId;
    }

    const rows = await this.prisma.employeeSkill.findMany({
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
      orderBy: [{ skillName: 'asc' }],
    });

    const items = rows.map((r) => {
      const currentLevel = r.currentLevel ?? 1;
      const requiredLevel = r.requiredLevel ?? 3;
      const gap = Math.max(0, requiredLevel - currentLevel);
      return {
        id: r.id,
        userId: r.userId,
        employeeName: r.user?.fullName || 'Nhân sự',
        employeeEmail: r.user?.email || '',
        department: r.user?.department?.name || 'Khối Kỹ thuật & Công nghệ',
        skillName: r.skillName,
        currentLevel,
        requiredLevel,
        currentPercent: currentLevel * 20,
        targetPercent: requiredLevel * 20,
        gap,
        priority: gap >= 2 ? 'HIGH' : gap === 1 ? 'MEDIUM' : 'OK',
        createdAt: r.createdAt,
      };
    });

    const avgGapLevels =
      items.length > 0
        ? Number(
            (items.reduce((acc, s) => acc + s.gap, 0) / items.length).toFixed(2),
          )
        : 0;

    return {
      total: items.length,
      gapCount: items.filter((s) => s.gap > 0).length,
      highPriorityCount: items.filter((s) => s.priority === 'HIGH').length,
      avgGapLevels,
      items,
    };
  }

  async createSkill(
    actor: { id: string; role: string },
    dto: {
      userId?: string;
      skillName: string;
      currentLevel?: number;
      requiredLevel?: number;
    },
  ) {
    const isHr = this.isHrOrManager(actor.role);
    if (!isHr) {
      throw new ForbiddenException(
        'Chỉ Quản trị HR hoặc Quản lý mới có quyền thêm kỹ năng vào khung năng lực',
      );
    }
    if (!dto.skillName?.trim()) {
      throw new BadRequestException('Tên kỹ năng là bắt buộc');
    }
    const targetUserId = dto.userId || actor.id;

    return this.prisma.employeeSkill.create({
      data: {
        userId: targetUserId,
        skillName: dto.skillName.trim(),
        currentLevel: this.clampLevel(dto.currentLevel, 2),
        requiredLevel: this.clampLevel(dto.requiredLevel, 4),
      },
    });
  }

  async updateSkill(
    id: string,
    actor: { id: string; role: string },
    dto: Partial<{
      skillName: string;
      currentLevel: number;
      requiredLevel: number;
    }>,
  ) {
    const existing = await this.prisma.employeeSkill.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Không tìm thấy kỹ năng');
    }
    const isHr = this.isHrOrManager(actor.role);
    if (!isHr && existing.userId !== actor.id) {
      throw new ForbiddenException('Bạn không có quyền chỉnh sửa kỹ năng này');
    }

    return this.prisma.employeeSkill.update({
      where: { id },
      data: {
        // Chỉ HR/Manager được đổi tên kỹ năng và mức chuẩn yêu cầu công ty
        ...(isHr && dto.skillName !== undefined
          ? { skillName: dto.skillName.trim() }
          : {}),
        ...(dto.currentLevel !== undefined
          ? { currentLevel: this.clampLevel(dto.currentLevel, existing.currentLevel ?? 1) }
          : {}),
        ...(isHr && dto.requiredLevel !== undefined
          ? { requiredLevel: this.clampLevel(dto.requiredLevel, existing.requiredLevel ?? 3) }
          : {}),
      },
    });
  }

  async deleteSkill(id: string, actor: { id: string; role: string }) {
    const isHr = this.isHrOrManager(actor.role);
    if (!isHr) {
      throw new ForbiddenException(
        'Chỉ Quản trị HR hoặc Quản lý mới có quyền xóa kỹ năng khỏi khung năng lực',
      );
    }
    const existing = await this.prisma.employeeSkill.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Không tìm thấy kỹ năng');
    }
    await this.prisma.employeeSkill.delete({ where: { id } });
    return { deleted: true, id };
  }

  async seedDefaultSkills(actor: { id: string; role: string }, userId?: string) {
    const targetUserId =
      this.isHrOrManager(actor.role) && userId ? userId : actor.id;
    const count = await this.prisma.employeeSkill.count({
      where: { userId: targetUserId },
    });
    if (count > 0) {
      return this.listSkills(actor, targetUserId);
    }

    await this.prisma.employeeSkill.createMany({
      data: [
        { userId: targetUserId, skillName: 'Cloud & AWS DevOps', currentLevel: 2, requiredLevel: 4 },
        { userId: targetUserId, skillName: 'Kiến trúc Hệ thống Phân tán', currentLevel: 2, requiredLevel: 4 },
        { userId: targetUserId, skillName: 'TypeScript & Next.js', currentLevel: 3, requiredLevel: 4 },
        { userId: targetUserId, skillName: 'AI & Tự động hóa Quy trình', currentLevel: 2, requiredLevel: 4 },
        { userId: targetUserId, skillName: 'Phối hợp Agile & Scrum', currentLevel: 4, requiredLevel: 4 },
        { userId: targetUserId, skillName: 'Kiểm thử & An toàn Thông tin', currentLevel: 3, requiredLevel: 4 },
      ],
    });

    return this.listSkills(actor, targetUserId);
  }

  // ===================== CERTIFICATIONS CRUD =====================

  async listCertifications(actor: { id: string; role: string }, userId?: string) {
    const isHr = this.isHrOrManager(actor.role);
    const where: any = {};
    if (!isHr) {
      where.userId = actor.id;
    } else if (userId) {
      where.userId = userId;
    }

    const rows = await this.prisma.certification.findMany({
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
      orderBy: [{ expirationDate: 'asc' }, { createdAt: 'desc' }],
    });

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    return rows.map((c) => {
      let daysLeft: number | null = null;
      let expiryStatus: 'NO_EXPIRY' | 'EXPIRED' | 'URGENT' | 'EXPIRING_SOON' | 'VALID' =
        'NO_EXPIRY';
      if (c.expirationDate) {
        daysLeft = Math.ceil(
          (new Date(c.expirationDate).getTime() - today.getTime()) / 86_400_000,
        );
        if (daysLeft < 0) expiryStatus = 'EXPIRED';
        else if (daysLeft <= 7) expiryStatus = 'URGENT';
        else if (daysLeft <= 30) expiryStatus = 'EXPIRING_SOON';
        else expiryStatus = 'VALID';
      }

      return {
        ...c,
        employeeName: c.user?.fullName || 'Nhân sự',
        employeeEmail: c.user?.email || '',
        department: c.user?.department?.name || 'Khối Kỹ thuật & Công nghệ',
        daysLeft,
        expiryStatus,
      };
    });
  }

  async createCertification(
    actor: { id: string; role: string },
    dto: {
      userId?: string;
      name: string;
      issuer?: string;
      issueDate: string;
      expirationDate?: string | null;
      credentialId?: string;
    },
  ) {
    if (!dto.name?.trim() || !dto.issueDate) {
      throw new BadRequestException('Tên chứng chỉ và ngày cấp là bắt buộc');
    }
    const issue = new Date(dto.issueDate);
    if (Number.isNaN(issue.getTime())) {
      throw new BadRequestException('Ngày cấp chứng chỉ không hợp lệ');
    }
    const expiry = dto.expirationDate ? new Date(dto.expirationDate) : null;
    if (expiry && Number.isNaN(expiry.getTime())) {
      throw new BadRequestException('Ngày hết hạn chứng chỉ không hợp lệ');
    }
    if (expiry && expiry < issue) {
      throw new BadRequestException('Ngày hết hạn không được trước ngày cấp');
    }

    const isHr = this.isHrOrManager(actor.role);
    const targetUserId = isHr && dto.userId ? dto.userId : actor.id;

    return this.prisma.certification.create({
      data: {
        userId: targetUserId,
        name: dto.name.trim(),
        issuer: dto.issuer?.trim() || null,
        issueDate: issue,
        expirationDate: expiry,
        credentialId: dto.credentialId?.trim() || null,
        verificationMode: 'MANUAL',
        approvalStatus: isHr ? 'APPROVED' : 'PENDING_APPROVAL',
      },
    });
  }

  async updateCertification(
    id: string,
    actor: { id: string; role: string },
    dto: Partial<{
      name: string;
      issuer: string;
      issueDate: string;
      expirationDate: string | null;
      credentialId: string;
      approvalStatus: string;
    }>,
  ) {
    const existing = await this.prisma.certification.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Không tìm thấy chứng chỉ');
    }
    const isHr = this.isHrOrManager(actor.role);
    if (!isHr) {
      if (existing.userId !== actor.id) {
        throw new ForbiddenException('Bạn không có quyền chỉnh sửa chứng chỉ này');
      }
      if (existing.approvalStatus === 'APPROVED') {
        throw new ForbiddenException(
          'Chứng chỉ đã được HR xác minh, nhân viên không thể tự chỉnh sửa. Vui lòng liên hệ HR nếu cần cập nhật.',
        );
      }
    }

    const allowedApprovalStatuses = new Set(['PENDING_APPROVAL', 'APPROVED', 'REJECTED']);
    if (
      isHr &&
      dto.approvalStatus !== undefined &&
      !allowedApprovalStatuses.has(dto.approvalStatus)
    ) {
      throw new BadRequestException('Trạng thái phê duyệt chứng chỉ không hợp lệ');
    }

    let parsedIssue: Date | undefined = undefined;
    if (dto.issueDate !== undefined) {
      parsedIssue = new Date(dto.issueDate);
      if (Number.isNaN(parsedIssue.getTime())) {
        throw new BadRequestException('Ngày cấp chứng chỉ không hợp lệ');
      }
    }
    let parsedExpiry: Date | null | undefined = undefined;
    if (dto.expirationDate !== undefined) {
      if (dto.expirationDate) {
        parsedExpiry = new Date(dto.expirationDate);
        if (Number.isNaN(parsedExpiry.getTime())) {
          throw new BadRequestException('Ngày hết hạn chứng chỉ không hợp lệ');
        }
      } else {
        parsedExpiry = null;
      }
    }
    const effectiveIssue = parsedIssue ?? existing.issueDate;
    const effectiveExpiry =
      parsedExpiry !== undefined ? parsedExpiry : existing.expirationDate;
    if (effectiveExpiry && effectiveIssue && effectiveExpiry < effectiveIssue) {
      throw new BadRequestException('Ngày hết hạn không được trước ngày cấp');
    }

    const updated = await this.prisma.certification.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.issuer !== undefined ? { issuer: dto.issuer?.trim() || null } : {}),
        ...(parsedIssue !== undefined ? { issueDate: parsedIssue } : {}),
        ...(parsedExpiry !== undefined ? { expirationDate: parsedExpiry } : {}),
        ...(dto.credentialId !== undefined
          ? { credentialId: dto.credentialId?.trim() || null }
          : {}),
        ...(isHr && dto.approvalStatus !== undefined
          ? { approvalStatus: dto.approvalStatus }
          : {}),
      },
    });

    // Đồng bộ đề xuất CERT_VERIFICATION_APPROVAL đang chờ duyệt khi nhân sự chỉnh sửa hoặc HR duyệt/từ chối trực tiếp
    if (typeof this.prisma.aiActionProposal?.findMany === 'function') {
      const pendingProposals = await this.prisma.aiActionProposal
        .findMany({
          where: {
            module: 'TRAINING',
            actionType: 'CERT_VERIFICATION_APPROVAL',
            status: 'PENDING_APPROVAL',
          },
          select: { id: true, targetName: true, payload: true },
          take: 100,
        })
        .catch(() => []);

      for (const prop of pendingProposals) {
        const payload =
          prop.payload && typeof prop.payload === 'object'
            ? (prop.payload as Record<string, any>)
            : null;
        if (payload?.certificationId !== id) continue;

        if (isHr && (dto.approvalStatus === 'REJECTED' || dto.approvalStatus === 'APPROVED')) {
          await this.prisma.aiActionProposal
            .update({
              where: { id: prop.id },
              data: {
                status:
                  dto.approvalStatus === 'REJECTED' ? 'REJECTED' : 'APPROVED_EXECUTED',
                reviewedBy: (actor as any)?.email || actor.id,
                reviewedAt: new Date(),
                reviewNote:
                  dto.approvalStatus === 'REJECTED'
                    ? 'HR từ chối chứng chỉ trong bảng hồ sơ (không gửi email duyệt)'
                    : 'HR đã xác minh trực tiếp chứng chỉ trong bảng hồ sơ',
              },
            })
            .catch(() => {});
        } else if (dto.name !== undefined || dto.issuer !== undefined || dto.expirationDate !== undefined) {
          const nextName = updated.name;
          const nextIssuer = updated.issuer;
          const nextDue = updated.expirationDate
            ? updated.expirationDate.toISOString().slice(0, 10)
            : updated.issueDate.toISOString().slice(0, 10);
          await this.prisma.aiActionProposal
            .update({
              where: { id: prop.id },
              data: {
                title: `Duyệt chứng chỉ quét Camera: ${nextName}`,
                draftSubject: `[UpCareer] Xác nhận duyệt chứng chỉ chuyên môn: ${nextName}`,
                draftBody: `Xin chào ${prop.targetName || 'Anh/Chị'},\n\nPhòng Nhân sự UpCareer đã đối chiếu ảnh chụp chứng chỉ "${nextName}"${nextIssuer ? ` (${nextIssuer})` : ''} và xác nhận cập nhật vào hồ sơ đào tạo của bạn.\n\nTrân trọng,\nPhòng Nhân sự UpCareer`,
                payload: {
                  ...payload,
                  courseName: nextName,
                  dueDate: nextDue,
                },
              },
            })
            .catch(() => {});
        }
      }
    }

    return updated;
  }

  async deleteCertification(id: string, actor: { id: string; role: string }) {
    const existing = await this.prisma.certification.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Không tìm thấy chứng chỉ');
    }
    const isHr = this.isHrOrManager(actor.role);
    if (!isHr) {
      if (existing.userId !== actor.id) {
        throw new ForbiddenException('Bạn không có quyền xóa chứng chỉ này');
      }
      if (existing.approvalStatus === 'APPROVED') {
        throw new ForbiddenException(
          'Chứng chỉ đã được HR xác minh không thể tự xóa. Vui lòng liên hệ HR nếu cần điều chỉnh.',
        );
      }
    }
    await this.prisma.certification.delete({ where: { id } });
    return { deleted: true, id };
  }

  async seedDefaultCertifications(
    actor: { id: string; role: string },
    userId?: string,
  ) {
    const targetUserId =
      this.isHrOrManager(actor.role) && userId ? userId : actor.id;
    const count = await this.prisma.certification.count({
      where: { userId: targetUserId },
    });
    if (count > 0) {
      return this.listCertifications(actor, targetUserId);
    }

    const now = Date.now();
    const dayMs = 86_400_000;
    await this.prisma.certification.createMany({
      data: [
        {
          userId: targetUserId,
          name: 'AWS Solutions Architect Associate',
          issuer: 'Amazon Web Services',
          issueDate: new Date(now - 340 * dayMs),
          expirationDate: new Date(now + 20 * dayMs),
          credentialId: 'AWS-SAA-2026-01',
          verificationMode: 'MANUAL',
          approvalStatus: 'APPROVED',
        },
        {
          userId: targetUserId,
          name: 'Certified Kubernetes Administrator (CKA)',
          issuer: 'Cloud Native Computing Foundation',
          issueDate: new Date(now - 200 * dayMs),
          expirationDate: new Date(now + 165 * dayMs),
          credentialId: 'LF-CKA-88412',
          verificationMode: 'MANUAL',
          approvalStatus: 'APPROVED',
        },
        {
          userId: targetUserId,
          name: 'Professional Scrum Master I (PSM I)',
          issuer: 'Scrum.org',
          issueDate: new Date(now - 180 * dayMs),
          expirationDate: null,
          credentialId: 'PSM1-99301',
          verificationMode: 'MANUAL',
          approvalStatus: 'APPROVED',
        },
      ],
    });

    return this.listCertifications(actor, targetUserId);
  }

  // ===================== TRAINING ROI CRUD =====================

  async listTrainingRoi(actor: { id: string; role: string }, userId?: string) {
    if (!this.isHrOrManager(actor.role)) {
      throw new ForbiddenException(
        'Dữ liệu ngân sách và hiệu quả đầu tư Training ROI chỉ dành cho Quản trị HR / Quản lý',
      );
    }
    const where: any = {};
    if (userId) {
      where.userId = userId;
    }

    const rows = await this.prisma.trainingROI.findMany({
      where,
      include: {
        user: { select: { id: true, fullName: true, email: true } },
      },
      orderBy: [{ trainingDate: 'desc' }, { createdAt: 'desc' }],
    });

    const items = rows.map((r) => {
      const netValue = r.benefit - r.cost;
      const roiPercent =
        r.cost > 0 ? Number((((r.benefit - r.cost) / r.cost) * 100).toFixed(1)) : 0;
      return {
        ...r,
        employeeName: r.user?.fullName || 'Toàn công ty',
        netValue,
        roiPercent,
      };
    });

    const totalCost = items.reduce((s, r) => s + r.cost, 0);
    const totalBenefit = items.reduce((s, r) => s + r.benefit, 0);
    const netValue = totalBenefit - totalCost;
    const roiPercent =
      totalCost > 0
        ? Number((((totalBenefit - totalCost) / totalCost) * 100).toFixed(1))
        : 0;

    return {
      summary: {
        totalPrograms: items.length,
        totalCost,
        totalBenefit,
        netValue,
        roiPercent,
      },
      items,
    };
  }

  async createTrainingRoi(
    actor: { id: string; role: string },
    dto: {
      userId?: string;
      trainingName: string;
      description?: string;
      cost: number;
      benefit: number;
      trainingDate?: string;
    },
  ) {
    if (!dto.trainingName?.trim()) {
      throw new BadRequestException('Tên chương trình đào tạo là bắt buộc');
    }
    const cost = Number(dto.cost);
    const benefit = Number(dto.benefit);
    if (!Number.isFinite(cost) || cost < 0 || !Number.isFinite(benefit) || benefit < 0) {
      throw new BadRequestException('Chi phí và giá trị lợi ích phải là số không âm');
    }

    let parsedTrainingDate = new Date();
    if (dto.trainingDate) {
      parsedTrainingDate = new Date(dto.trainingDate);
      if (Number.isNaN(parsedTrainingDate.getTime())) {
        throw new BadRequestException('Ngày triển khai đào tạo không hợp lệ');
      }
    }

    return this.prisma.trainingROI.create({
      data: {
        userId: dto.userId || actor.id,
        trainingName: dto.trainingName.trim(),
        description: dto.description?.trim() || null,
        cost,
        benefit,
        trainingDate: parsedTrainingDate,
      },
    });
  }

  async updateTrainingRoi(
    id: string,
    dto: Partial<{
      trainingName: string;
      description: string;
      cost: number;
      benefit: number;
      trainingDate: string;
    }>,
  ) {
    const existing = await this.prisma.trainingROI.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Không tìm thấy bản ghi Training ROI');
    }
    if (dto.trainingName !== undefined && !dto.trainingName.trim()) {
      throw new BadRequestException('Tên chương trình đào tạo không được để trống');
    }
    if (dto.cost !== undefined && (!Number.isFinite(Number(dto.cost)) || Number(dto.cost) < 0)) {
      throw new BadRequestException('Chi phí đào tạo phải là số không âm');
    }
    if (
      dto.benefit !== undefined &&
      (!Number.isFinite(Number(dto.benefit)) || Number(dto.benefit) < 0)
    ) {
      throw new BadRequestException('Giá trị lợi ích đào tạo phải là số không âm');
    }
    let parsedDate: Date | undefined = undefined;
    if (dto.trainingDate !== undefined && dto.trainingDate) {
      parsedDate = new Date(dto.trainingDate);
      if (Number.isNaN(parsedDate.getTime())) {
        throw new BadRequestException('Ngày triển khai đào tạo không hợp lệ');
      }
    }
    return this.prisma.trainingROI.update({
      where: { id },
      data: {
        ...(dto.trainingName !== undefined
          ? { trainingName: dto.trainingName.trim() }
          : {}),
        ...(dto.description !== undefined
          ? { description: dto.description?.trim() || null }
          : {}),
        ...(dto.cost !== undefined ? { cost: Number(dto.cost) } : {}),
        ...(dto.benefit !== undefined ? { benefit: Number(dto.benefit) } : {}),
        ...(parsedDate !== undefined ? { trainingDate: parsedDate } : {}),
      },
    });
  }

  async deleteTrainingRoi(id: string) {
    const existing = await this.prisma.trainingROI.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Không tìm thấy bản ghi Training ROI');
    }
    await this.prisma.trainingROI.delete({ where: { id } });
    return { deleted: true, id };
  }

  async seedDefaultTrainingRoi(actor: { id: string; role: string }) {
    const existing = await this.prisma.trainingROI.count();
    if (existing > 0) {
      return this.listTrainingRoi(actor);
    }

    const now = Date.now();
    const dayMs = 86_400_000;
    await this.prisma.trainingROI.createMany({
      data: [
        {
          userId: actor.id,
          trainingName: 'Tài trợ chứng chỉ AWS Solutions Architect',
          description: 'Giảm 35% sự cố hạ tầng cloud và rút ngắn thời gian triển khai CI/CD.',
          cost: 12_000_000,
          benefit: 42_000_000,
          trainingDate: new Date(now - 60 * dayMs),
        },
        {
          userId: actor.id,
          trainingName: 'Chương trình Kiến trúc Next.js & NestJS Enterprise',
          description: 'Tăng tốc độ hoàn thành Sprint và giảm tỷ lệ lỗi regression trên production.',
          cost: 18_000_000,
          benefit: 51_000_000,
          trainingDate: new Date(now - 35 * dayMs),
        },
        {
          userId: actor.id,
          trainingName: 'Đào tạo Ứng dụng AI & Tự động hóa Quy trình Nội bộ',
          description: 'Tiết kiệm trung bình 6 giờ xử lý thủ công mỗi tuần cho đội ngũ HR & Kỹ thuật.',
          cost: 15_000_000,
          benefit: 58_000_000,
          trainingDate: new Date(now - 15 * dayMs),
        },
      ],
    });

    return this.listTrainingRoi(actor);
  }

  // ===================== LOCAL LLM + RAG SKILL GAP & ROI ROADMAP =====================

  async generateAiRoadmap(
    actor: { id: string; role: string; email?: string; fullName?: string },
    dto: { userId?: string; createProposals?: boolean },
  ) {
    const isHr = this.isHrOrManager(actor.role);
    const targetUserId = isHr ? dto.userId : actor.id;
    const [skillsData, roiData] = await Promise.all([
      this.listSkills(actor, targetUserId),
      isHr
        ? this.listTrainingRoi(actor, targetUserId)
        : Promise.resolve({
            summary: {
              totalPrograms: 0,
              totalCost: 0,
              totalBenefit: 0,
              netValue: 0,
              roiPercent: 0,
            },
            items: [],
          }),
    ]);

    const gapItems = skillsData.items
      .filter((s) => s.gap > 0)
      .sort((a, b) => b.gap - a.gap);

    const kb = await this.aiService.retrieveContext(
      'khung năng lực kỹ sư IT 5 cấp khoảng trống kỹ năng skill gap 4 giờ học tập tài trợ 100% chứng chỉ Training ROI',
      (actor.role as ViewerRole) || 'EMPLOYEE',
      'TRAINING_MATRIX',
      3,
    );

    const gapsText = gapItems
      .slice(0, 10)
      .map(
        (g) =>
          `- ${g.employeeName} (${g.employeeEmail}): ${g.skillName} (Cấp ${g.currentLevel} -> ${g.requiredLevel}, chênh ${g.gap} cấp, ưu tiên ${g.priority})`,
      )
      .join('\n');

    const roiSummaryText =
      roiData.summary.totalPrograms > 0
        ? `Tổng ${roiData.summary.totalPrograms} chương trình | Chi phí: ${roiData.summary.totalCost.toLocaleString('vi-VN')} VNĐ | Giá trị mang lại: ${roiData.summary.totalBenefit.toLocaleString('vi-VN')} VNĐ | ROI trung bình: ${roiData.summary.roiPercent}%`
        : 'Chưa có số liệu Training ROI trong cơ sở dữ liệu.';

    const fallback = (): GeneratedTrainingRoadmap => ({
      overallSummary:
        gapItems.length > 0
          ? `Phát hiện ${gapItems.length} khoảng trống kỹ năng cần bồi dưỡng (trong đó ${gapItems.filter((g) => g.priority === 'HIGH').length} mục Ưu tiên CAO chênh từ 2 cấp trở lên theo Khung năng lực 5 cấp).`
          : 'Toàn bộ kỹ năng đang theo dõi đều đạt mức chuẩn mục tiêu của vị trí. Khuyến khích duy trì chứng chỉ chuyên môn hiện có.',
      roiInsight:
        roiData.summary.totalPrograms > 0
          ? `Tỷ suất hoàn vốn đào tạo (Training ROI) hiện đạt ${roiData.summary.roiPercent}% trên ${roiData.summary.totalPrograms} chương trình, chứng minh hiệu quả tích cực của chính sách đầu tư đào tạo và tài trợ 100% chứng chỉ.`
          : 'Khuyến nghị cập nhật chi phí và giá trị mang lại của từng khóa học để theo dõi tỷ suất Training ROI hàng quý.',
      recommendedRoadmap: gapItems.slice(0, 5).map((g) => {
        const rec = this.recommendCourseForSkill(g.skillName);
        return {
          skillName: g.skillName,
          priority: g.gap >= 2 ? 'HIGH' : 'MEDIUM',
          recommendedCourse: rec.course,
          estimatedHours: g.gap >= 2 ? 32 : 16,
          rationale: `Khoảng cách ${g.gap} cấp độ ở kỹ năng ${g.skillName} (Cấp ${g.currentLevel} → ${g.requiredLevel}) cần ưu tiên bổ trợ thực chiến theo Khung Năng lực Kỹ sư IT.`,
          studyAllowance:
            g.gap >= 2
              ? '4 giờ học tập/tuần trong giờ làm việc + Tài trợ 100% phí thi chứng chỉ'
              : 'Hoàn thành khóa học bổ trợ trong quý bằng tài khoản Coursera/Udemy Business',
        };
      }),
      draftSubject: `[UpCareer L&D] Lộ trình phát triển kỹ năng cá nhân hóa`,
      draftBody: `Xin chào anh/chị, dựa trên Khung Năng lực Kỹ sư IT và kết quả rà soát kỹ năng hiện tại, Phòng Đào tạo đề xuất lộ trình khóa học trọng tâm kèm quyền lợi 4 giờ tự học/tuần và tài trợ 100% lệ phí chứng chỉ chiến lược.`,
    });

    const prompt = buildTrainingSkillGapPrompt({
      scopeLabel: isHr
        ? dto.userId
          ? `Nhân sự cụ thể (${gapItems[0]?.employeeName || dto.userId})`
          : 'Toàn bộ nhân sự đang theo dõi kỹ năng'
        : `Cá nhân (${actor.fullName || actor.email})`,
      gapsText,
      roiSummaryText,
      kbContext: kb.contextBlock,
    });

    const llmResult = await invokeLocalLlmJson<GeneratedTrainingRoadmap>(
      prompt.systemPrompt,
      prompt.userPrompt,
      fallback,
      (parsed, fb) => ({
        overallSummary:
          typeof parsed.overallSummary === 'string' && parsed.overallSummary.trim()
            ? parsed.overallSummary.trim()
            : fb.overallSummary,
        roiInsight:
          typeof parsed.roiInsight === 'string' && parsed.roiInsight.trim()
            ? parsed.roiInsight.trim()
            : fb.roiInsight,
        recommendedRoadmap:
          Array.isArray(parsed.recommendedRoadmap) && parsed.recommendedRoadmap.length > 0
            ? parsed.recommendedRoadmap.slice(0, 6).map((item: any, idx: number) => ({
                skillName: String(
                  item?.skillName || fb.recommendedRoadmap[idx]?.skillName || 'Kỹ năng chuyên môn',
                ).trim(),
                priority: item?.priority === 'HIGH' ? 'HIGH' : 'MEDIUM',
                recommendedCourse: String(
                  item?.recommendedCourse ||
                    fb.recommendedRoadmap[idx]?.recommendedCourse ||
                    'Khóa học chuyên sâu',
                ).trim(),
                estimatedHours:
                  Number(item?.estimatedHours) > 0
                    ? Math.round(Number(item.estimatedHours))
                    : 24,
                rationale: String(
                  item?.rationale || fb.recommendedRoadmap[idx]?.rationale || '',
                ).trim(),
                studyAllowance: String(
                  item?.studyAllowance ||
                    fb.recommendedRoadmap[idx]?.studyAllowance ||
                    'Tài khoản học tập Udemy/Coursera doanh nghiệp',
                ).trim(),
              }))
            : fb.recommendedRoadmap,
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

    let proposalsCreated = 0;
    if (dto.createProposals && isHr) {
      for (const gap of gapItems.slice(0, 3)) {
        const matchedRoad = llmResult.data.recommendedRoadmap.find(
          (r) => r.skillName.toLowerCase() === gap.skillName.toLowerCase(),
        );
        const rec = this.recommendCourseForSkill(gap.skillName);
        const courseName = matchedRoad?.recommendedCourse || rec.course;
        const studyAllowance =
          matchedRoad?.studyAllowance ||
          (gap.gap >= 2
            ? '4 giờ học tập/tuần trong giờ làm việc + Tài trợ 100% phí thi chứng chỉ'
            : 'Khuyến khích hoàn thành trong quý trên Coursera/Udemy Business');

        const exists = await this.prisma.aiActionProposal.findFirst({
          where: {
            module: 'TRAINING',
            targetEmail: gap.employeeEmail,
            status: 'PENDING_APPROVAL',
            title: { contains: gap.skillName },
          },
        });
        if (!exists && gap.employeeEmail) {
          await this.prisma.aiActionProposal.create({
            data: {
              module: 'TRAINING',
              actionType: 'COURSE_RECOMMENDATION',
              targetName: gap.employeeName,
              targetEmail: gap.employeeEmail,
              department: gap.department,
              title: `Đề xuất lộ trình học "${gap.skillName}" (Cấp ${gap.currentLevel} -> ${gap.requiredLevel}) cho ${gap.employeeName}`,
              aiSummary:
                matchedRoad?.rationale ||
                `Khoảng cách ${gap.gap} cấp độ (${gap.priority}). Khóa học gợi ý: ${courseName}. Quyền lợi: ${studyAllowance}.`,
              kbCitations: kb.citations as any,
              draftSubject: `[UpCareer L&D] Lộ trình đào tạo cá nhân hóa: ${courseName}`,
              draftBody: `Xin chào ${gap.employeeName}, dựa trên Khung Năng lực Kỹ sư IT, Phòng Đào tạo đề xuất khóa học "${courseName}" nhằm nâng kỹ năng ${gap.skillName} từ Cấp ${gap.currentLevel} lên Cấp ${gap.requiredLevel}. Quyền lợi áp dụng: ${studyAllowance}.`,
              payload: {
                userId: gap.userId,
                employeeName: gap.employeeName,
                email: gap.employeeEmail,
                department: gap.department,
                skillName: gap.skillName,
                currentLevel: gap.currentLevel,
                requiredLevel: gap.requiredLevel,
                recommendedCourse: courseName,
                learningUrl: rec.url,
                kbPolicy: kb.citations[0]?.sourceCode || 'KB-TRAINING-01',
                studyAllowance,
                llmModel: process.env.OLLAMA_LLM_MODEL || 'qwen2.5:3b',
              },
              webhookPath: '/webhook/recommend-courses',
              status: 'PENDING_APPROVAL',
            },
          });
          proposalsCreated += 1;
        }
      }
    }

    return {
      status: 'success',
      model: llmResult.model,
      usedLocalLlm: llmResult.usedLocalLlm,
      kbCitations: kb.citations,
      roadmap: isHr
        ? llmResult.data
        : {
            ...llmResult.data,
            roiInsight: '',
          },
      roiSummary: isHr ? roiData.summary : null,
      proposalsCreated,
      message:
        proposalsCreated > 0
          ? `Trợ Lý UpCareer đã phân tích Skill Gap/ROI và tạo ${proposalsCreated} đề xuất lộ trình học trong Cổng Duyệt Bán Tự Động!`
          : isHr
            ? 'Trợ Lý UpCareer đã hoàn tất phân tích Skill Gap & nhận định Training ROI từ dữ liệu thực tế!'
            : 'Trợ Lý UpCareer đã hoàn tất phân tích Skill Gap & lộ trình khóa học cá nhân cho bạn!',
    };
  }

  async createCertExpiryReminderProposal(certId: string) {
    const cert = await this.prisma.certification.findUnique({
      where: { id: certId },
      include: { user: true },
    });
    if (!cert) {
      throw new NotFoundException('Không tìm thấy chứng chỉ để tạo nhắc nhở');
    }

    let dueDate = '30/12/2026';
    if (cert.expirationDate) {
      const d = new Date(cert.expirationDate);
      if (!Number.isNaN(d.getTime())) {
        const dd = String(d.getDate()).padStart(2, '0');
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        dueDate = `${dd}/${mm}/${d.getFullYear()}`;
      }
    }

    return this.aiService.draftTrainingReminderProposal({
      employeeName: cert.user.fullName,
      employeeEmail: cert.user.email,
      courseName: cert.name,
      dueDate,
      progress: 85,
    });
  }
}
