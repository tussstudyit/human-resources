import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UnauthorizedException,
  UploadedFile,
  UseInterceptors,
  UseGuards,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { JwtService } from '@nestjs/jwt';
import { Role } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { jwtSecret } from '../auth/jwt-secret.js';
import { AiService, ViewerRole } from './ai.service.js';

@Controller('ai')
export class AiController {
  constructor(
    private readonly aiService: AiService,
    private readonly jwtService: JwtService,
  ) {}

  private async resolveCaller(req: any): Promise<{ role: ViewerRole; email?: string; fullName?: string }> {
    const apiKeyHeader: string | undefined = req?.headers?.['x-api-key'];
    if (process.env.N8N_API_KEY && apiKeyHeader && apiKeyHeader === process.env.N8N_API_KEY) {
      return {
        role: 'HR',
        email: 'n8n-automation@upcareer.local',
        fullName: 'n8n Internal Automation',
      };
    }
    const authHeader: string | undefined = req?.headers?.authorization;
    if (authHeader?.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim();
      try {
        const decoded: any = this.jwtService.verify(token, {
          secret: jwtSecret(),
        });
        // Always resolve live role & active state from PostgreSQL so stale JWTs
        // after role downgrade (e.g. HR -> EMPLOYEE) can never access HR_ONLY data.
        const liveUser = await this.aiService.resolveLiveUserRole(
          decoded?.sub,
          decoded?.email,
        );
        if (liveUser) {
          return liveUser;
        }
      } catch {
        // Fallback to GUEST when token is invalid or expired
      }
    }
    return { role: 'GUEST' };
  }

  private async assertInternalServiceOrHr(req: any, apiKeyHeader?: string) {
    const expected = process.env.N8N_API_KEY;
    if (expected && apiKeyHeader && apiKeyHeader === expected) {
      return;
    }
    const caller = await this.resolveCaller(req);
    if (caller.role === 'HR' || caller.role === 'MANAGER' || caller.role === 'EMPLOYEE') {
      return;
    }
    throw new UnauthorizedException('Yêu cầu xác thực nội bộ hoặc đăng nhập');
  }

  @Get('status')
  getStatus() {
    return this.aiService.getStatus();
  }

  @Get('kb/documents')
  async listDocuments(@Req() req: any, @Query('category') category?: string) {
    const caller = await this.resolveCaller(req);
    return this.aiService.listDocuments(caller.role, category);
  }

  @Post('kb/documents')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  createDocument(@Req() req: any, @Body() body: any) {
    return this.aiService.createDocument(body, req.user?.email);
  }

  @Post('kb/upload')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 10 * 1024 * 1024 },
    }),
  )
  uploadDocument(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Req() req: any,
    @Body() body: any,
  ) {
    return this.aiService.createDocumentFromUpload(file, body, req.user?.email);
  }

  @Patch('kb/documents/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  updateDocument(@Param('id') id: string, @Body() body: any) {
    return this.aiService.updateDocument(id, body);
  }

  @Delete('kb/documents/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  deleteDocument(@Param('id') id: string) {
    return this.aiService.deleteDocument(id);
  }

  @Post('kb/reindex')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  reindexKnowledgeBase() {
    return this.aiService.reindexAll();
  }

  @Get('kb/documents/:id/chunks')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  getDocumentChunks(@Param('id') id: string) {
    return this.aiService.getDocumentChunks(id);
  }

  @Post('kb/evaluate')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  evaluateRagQuality() {
    return this.aiService.evaluateRagQuality();
  }

  @Get('faqs')
  async listFaqs(
    @Req() req: any,
    @Query('category') category?: string,
    @Query('search') search?: string,
  ) {
    const caller = await this.resolveCaller(req);
    return this.aiService.listFaqs(caller.role, category, search);
  }

  @Post('faqs')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  createFaq(@Body() body: any) {
    return this.aiService.createFaq(body);
  }

  @Patch('faqs/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  updateFaq(@Param('id') id: string, @Body() body: any) {
    return this.aiService.updateFaq(id, body);
  }

  @Delete('faqs/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  deleteFaq(@Param('id') id: string) {
    return this.aiService.deleteFaq(id);
  }

  @Post('chat')
  async chat(
    @Req() req: any,
    @Body() body: { question: string; history?: Array<{ role: string; content: string }> },
  ) {
    const caller = await this.resolveCaller(req);
    return this.aiService.askRag(body?.question, caller.role, body?.history || []);
  }

  @Post('survey-submit')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.EMPLOYEE)
  submitEmployeeSurvey(@Req() req: any, @Body() body: any) {
    return this.aiService.analyzeSurveyIntake({
      employeeName: req.user?.fullName || body?.employeeName,
      employeeEmail: req.user?.email,
      department: body?.department || 'Khối Kỹ thuật & Sản phẩm',
      enpsScore: body?.enpsScore,
      textAnswer: body?.textAnswer,
    });
  }

  @Get('surveys')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  listSurveys() {
    return this.aiService.listSurveys();
  }

  @Get('skill-gaps')
  @UseGuards(JwtAuthGuard)
  getSkillGaps(@Req() req: any, @Query('propose') propose?: string) {
    const role = (req.user?.role || 'EMPLOYEE') as ViewerRole;
    return this.aiService.analyzeSkillGaps(
      role,
      req.user?.email,
      propose === 'true',
    );
  }

  @Get('proposals')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  listProposals(
    @Query('module') module?: string,
    @Query('status') status?: string,
  ) {
    return this.aiService.listProposals(module, status);
  }

  @Post('proposals/wellbeing')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  draftWellbeingProposal(@Body() body: any) {
    return this.aiService.draftWellbeingProposal(body);
  }

  @Post('proposals/training-reminder')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  draftTrainingReminderProposal(@Body() body: any) {
    return this.aiService.draftTrainingReminderProposal(body);
  }

  @Post('proposals/:id/approve')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  approveProposal(
    @Param('id') id: string,
    @Req() req: any,
    @Body() body: any,
  ) {
    return this.aiService.approveProposal(id, req.user?.email || 'hr@upcareer.vn', body);
  }

  @Post('proposals/:id/reject')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  rejectProposal(
    @Param('id') id: string,
    @Req() req: any,
    @Body() body: { reviewNote?: string },
  ) {
    return this.aiService.rejectProposal(
      id,
      req.user?.email || 'hr@upcareer.vn',
      body?.reviewNote,
    );
  }

  // Internal Webhook Bridges for n8n Workflows (WF_01, WF_02, WF_03, WF_11)
  @Post('workflows/survey-intake')
  async workflowSurveyIntake(
    @Req() req: any,
    @Headers('x-api-key') apiKey: string | undefined,
    @Body() body: any,
  ) {
    await this.assertInternalServiceOrHr(req, apiKey);
    return this.aiService.analyzeSurveyIntake(body);
  }

  @Post('workflows/pulse-digest')
  async workflowPulseDigest(
    @Req() req: any,
    @Headers('x-api-key') apiKey: string | undefined,
    @Body() body: any,
  ) {
    await this.assertInternalServiceOrHr(req, apiKey);
    return this.aiService.generatePulseDigest(body || {});
  }

  @Post('workflows/skill-gap-analysis')
  async workflowSkillGapAnalysis(
    @Req() req: any,
    @Headers('x-api-key') apiKey: string | undefined,
    @Body() body: any,
  ) {
    await this.assertInternalServiceOrHr(req, apiKey);
    return this.aiService.analyzeSkillGaps('HR', body?.email, false);
  }
}
