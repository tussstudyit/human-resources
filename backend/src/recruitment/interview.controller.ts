import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  Param,
  Patch,
  Post,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { Role } from '@prisma/client';
import type { Response } from 'express';
import { memoryStorage } from 'multer';
import { basename, dirname } from 'node:path';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import {
  InterviewAlternativeDto,
  UpdateInterviewDto,
} from './dto/interview.dto.js';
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

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  @Post('interviews/:id/cancel')
  cancel(@Param('id') id: string, @CurrentUser('id') actorId: string) {
    return this.interviews.cancel(id, actorId);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  @Get('interviews/:id/answers/:answer/:kind')
  async media(
    @Param('id') id: string,
    @Param('answer') answer: string,
    @Param('kind') kind: string,
    @Res() res: Response,
  ) {
    const file = await this.interviews.answerFile(id, answer, kind);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(basename(file), { root: dirname(file), cacheControl: false });
  }

  // Candidates use their tracking link, never an HR session.
  @UseGuards(TrackingGuard)
  @Header('Cache-Control', 'private, no-store')
  @Get('candidates/:id/interview')
  forCandidate(@Param('id') id: string) {
    return this.interviews.forCandidate(id);
  }

  @UseGuards(TrackingGuard)
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @Post('candidates/:id/interview/answers/:question/takes')
  beginTake(@Param('id') id: string, @Param('question') question: string) {
    return this.interviews.beginTake(id, question);
  }

  // Leaves room for five answers in a row plus retries on a weak connection.
  @UseGuards(TrackingGuard)
  @Throttle({ default: { limit: 12, ttl: 60000 } })
  @Post('candidates/:id/interview/answers/:question')
  @UseInterceptors(
    FileInterceptor('video', {
      storage: memoryStorage(),
      limits: {
        fileSize: 16 * 1024 * 1024,
        files: 1,
        fields: 1,
        fieldSize: 2048,
      },
    }),
  )
  submitAnswer(
    @Param('id') id: string,
    @Param('question') question: string,
    @UploadedFile() video: Express.Multer.File,
    @Body('metrics') metrics: string,
  ) {
    if (!video || video.size < 16)
      throw new BadRequestException('Thiếu video.');
    return this.interviews.submitAnswer(id, question, video.buffer, metrics);
  }

  @UseGuards(TrackingGuard)
  @Throttle({ default: { limit: 6, ttl: 60000 } })
  @Post('candidates/:id/interview/alternative')
  alternative(@Param('id') id: string, @Body() dto: InterviewAlternativeDto) {
    return this.interviews.requestAlternative(id, dto);
  }
}
