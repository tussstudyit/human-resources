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
import { OnboardingService } from './onboarding.service.js';
import type {
  OnboardingAiPlanDto,
  OnboardingTaskDto,
  UpdateOnboardingTaskDto,
} from './onboarding.service.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';

@Controller('onboarding')
@UseGuards(JwtAuthGuard)
export class OnboardingController {
  constructor(private readonly onboardingService: OnboardingService) {}

  @Get('my-tasks')
  async getMyTasks(@CurrentUser() user: any) {
    return this.onboardingService.getUserTasksWithProgress(user.id);
  }

  @Get('tasks')
  async getTasks(
    @CurrentUser() user: any,
    @Query('userId') userId?: string,
  ) {
    const isHr = user?.role === Role.HR || user?.role === Role.MANAGER;
    const targetId = isHr && userId ? userId : user.id;
    return this.onboardingService.getUserTasksWithProgress(targetId);
  }

  @Get('overview')
  @UseGuards(RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  async getTeamOverview() {
    return this.onboardingService.getTeamOverview();
  }

  @Post('seed')
  @UseGuards(RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  async seedTasks(
    @CurrentUser() user: any,
    @Body() body?: { userId?: string },
  ) {
    const targetId = body?.userId || user.id;
    return this.onboardingService.seedDefaultTasks(targetId);
  }

  @Post('tasks')
  @UseGuards(RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  async createTask(
    @CurrentUser() user: any,
    @Body() body: OnboardingTaskDto,
  ) {
    return this.onboardingService.createTask(user, body);
  }

  @Patch('tasks/:id')
  @UseGuards(RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  async updateTask(
    @Param('id') taskId: string,
    @CurrentUser() user: any,
    @Body() body: UpdateOnboardingTaskDto,
  ) {
    return this.onboardingService.updateTask(taskId, user, body);
  }

  @Delete('tasks/:id')
  @UseGuards(RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  async deleteTask(@Param('id') taskId: string, @CurrentUser() user: any) {
    return this.onboardingService.deleteTask(taskId, user);
  }

  @Patch('tasks/:id/toggle')
  async toggleTask(@Param('id') taskId: string, @CurrentUser() user: any) {
    return this.onboardingService.toggleTaskStatus(taskId, user);
  }

  @Post('ai-plan')
  @UseGuards(RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  async generateAiPlan(
    @CurrentUser() user: any,
    @Body() body: OnboardingAiPlanDto,
  ) {
    return this.onboardingService.generateAiOnboardingPlan(user, body);
  }

  @Post('proposals/:proposalId/apply-tasks')
  @UseGuards(RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  async applyProposalTasks(@Param('proposalId') proposalId: string) {
    return this.onboardingService.applyProposalTasks(proposalId);
  }

  @Post('checkin-proposal')
  @UseGuards(RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  async createCheckinProposal(
    @Body() body: { userId?: string; mentorEmail?: string },
  ) {
    return this.onboardingService.createCheckinProposal(body);
  }
}
