import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { PerformanceService } from './performance.service.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';

@Controller('performance')
export class PerformanceController {
  constructor(private readonly performanceService: PerformanceService) {}

  @Get('employees')
  async getEmployeesForReview(@Query('period') period?: string) {
    return this.performanceService.getEmployeesForReview(period || '2026-Q4', false);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  @Get('hr-employees')
  async getHrEmployeesForReview(@Query('period') period?: string) {
    return this.performanceService.getEmployeesForReview(period || '2026-Q4', true);
  }

  @Get('feedback-detail')
  async getFeedbackDetail(
    @Query('userId') userId?: string,
    @Query('email') email?: string,
    @Query('period') period?: string,
  ) {
    const data = await this.performanceService.getFeedbackDetail(
      userId,
      email,
      period || '2026-Q4',
    );
    return { data };
  }

  @Post('feedback-public')
  async submitPublicFeedback(@Body() body: any) {
    return this.performanceService.createFeedbackPublic(body);
  }

  @UseGuards(JwtAuthGuard)
  @Get('my-kpis')
  async getMyKpis(@CurrentUser() user: any) {
    return this.performanceService.getUserKpis(user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Get('kpis')
  async listKpis(
    @CurrentUser() user: any,
    @Query('userId') userId?: string,
    @Query('period') period?: string,
  ) {
    return this.performanceService.listKpis(user, { userId, period });
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  @Post('seed-kpis')
  async seedKpis(
    @CurrentUser() user: any,
    @Body() body?: { userId?: string },
  ) {
    const targetId = body?.userId || user.id;
    return this.performanceService.seedDefaultKpis(targetId);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  @Post('kpis')
  async addKpi(
    @CurrentUser() user: any,
    @Body()
    body: {
      userId?: string;
      metricName: string;
      targetValue: number;
      actualValue: number;
      period: string;
    },
  ) {
    return this.performanceService.upsertKpi(user.id, body, user.role);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  @Patch('kpis/:id')
  async updateKpi(
    @Param('id') id: string,
    @CurrentUser() user: any,
    @Body()
    body: Partial<{
      metricName: string;
      targetValue: number;
      actualValue: number;
      period: string;
    }>,
  ) {
    return this.performanceService.updateKpi(id, user, body);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  @Delete('kpis/:id')
  async deleteKpi(@Param('id') id: string, @CurrentUser() user: any) {
    return this.performanceService.deleteKpi(id, user);
  }

  @UseGuards(JwtAuthGuard)
  @Get('feedbacks')
  async listFeedbacks(
    @CurrentUser() user: any,
    @Query('revieweeId') revieweeId?: string,
    @Query('period') period?: string,
  ) {
    return this.performanceService.listFeedbacks(user, { revieweeId, period });
  }

  @UseGuards(JwtAuthGuard)
  @Post('feedback')
  async giveFeedback(
    @CurrentUser() user: any,
    @Body()
    body: { revieweeId: string; score: number; comment?: string; period: string },
  ) {
    return this.performanceService.createFeedback(user.id, body);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  @Patch('feedback/:id')
  async updateFeedback(
    @Param('id') id: string,
    @CurrentUser() user: any,
    @Body() body: Partial<{ score: number; comment: string; period: string }>,
  ) {
    return this.performanceService.updateFeedback(id, user, body);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  @Delete('feedback/:id')
  async deleteFeedback(@Param('id') id: string, @CurrentUser() user: any) {
    return this.performanceService.deleteFeedback(id, user);
  }

  @UseGuards(JwtAuthGuard)
  @Get('my-feedbacks')
  async getMyFeedbacks(@CurrentUser() user: any) {
    return this.performanceService.getMyReceivedFeedbacks(user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Get('dashboard')
  async getDashboard(@CurrentUser() user: any) {
    return this.performanceService.getDashboardSummary(user.id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  @Post('ai-summary')
  async generateAiSummary(
    @Body()
    body: { userId?: string; period?: string; createProposal?: boolean },
  ) {
    return this.performanceService.generateAiPerformanceSummary(body || {});
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  @Post('ai-reminder-proposal')
  async createReminderProposal(
    @Body() body: { userId?: string; period?: string },
  ) {
    return this.performanceService.createReminderProposal(body || {});
  }
}
