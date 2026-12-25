import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { DecisionDto, InterviewDto } from './dto/assessment.dto.js';
import { ResultsService, type Actor } from './results.service.js';

/** Test results and what HR does with them. */
@Controller('assessment')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.HR, Role.MANAGER)
export class ResultsController {
  constructor(private readonly results: ResultsService) {}

  @Header('Cache-Control', 'private, no-store')
  @Get('overview')
  overview() {
    return this.results.overview();
  }
  @Header('Cache-Control', 'private, no-store')
  @Get('results')
  list() {
    return this.results.results();
  }
  @HttpCode(200)
  @Post('attempts/:id/decision')
  decide(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DecisionDto,
    @CurrentUser() actor: Actor,
  ) {
    return this.results.decide(id, dto, actor);
  }
  @HttpCode(200)
  @Post('attempts/:id/interview')
  interview(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: InterviewDto,
    @CurrentUser() actor: Actor,
  ) {
    return this.results.interview(id, dto, actor);
  }
}
