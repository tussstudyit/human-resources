import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Role } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { UpdateInterviewDto } from './dto/interview.dto.js';
import { TrackingGuard } from './interview-media.js';
import { InterviewService } from './interview.service.js';

@Controller('recruitment')
export class InterviewController {
  constructor(private readonly interviews: InterviewService) {}

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  @Throttle({ default: { limit: 6, ttl: 60000 } })
  @Post('candidates/:id/interviews')
  create(@Param('id') id: string, @CurrentUser('id') actorId: string) {
    return this.interviews.create(id, actorId);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  @Header('Cache-Control', 'private, no-store')
  @Get('candidates/:id/interviews')
  list(@Param('id') id: string) {
    return this.interviews.list(id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  @Patch('interviews/:id')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateInterviewDto,
    @CurrentUser('id') actorId: string,
  ) {
    return this.interviews.update(id, dto, actorId);
  }

  // Candidates use their tracking link, never an HR session.
  @UseGuards(TrackingGuard)
  @Header('Cache-Control', 'private, no-store')
  @Get('candidates/:id/interview')
  forCandidate(@Param('id') id: string) {
    return this.interviews.forCandidate(id);
  }
}
