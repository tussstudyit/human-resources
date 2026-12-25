import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { TrackingGuard } from '../recruitment/tracking.guard.js';
import { AttemptService } from './attempt.service.js';
import { AnswerDto, SupportDto } from './dto/assessment.dto.js';

/**
 * The candidate's side, opened with their private link. A whole class may sit the
 * test behind one address, so the limit per address is higher than elsewhere.
 */
@Controller('assessment/candidates/:id/test')
@UseGuards(TrackingGuard)
@Throttle({ default: { limit: 1200, ttl: 60000 } })
export class TestController {
  constructor(private readonly attempts: AttemptService) {}

  @Header('Cache-Control', 'private, no-store')
  @Get()
  view(@Param('id') id: string) {
    return this.attempts.forCandidate(id);
  }
  @Header('Cache-Control', 'private, no-store')
  @HttpCode(200)
  @Post('start')
  start(@Param('id') id: string) {
    return this.attempts.start(id);
  }
  @Put('answers/:position')
  answer(
    @Param('id') id: string,
    @Param('position', ParseIntPipe) position: number,
    @Headers('x-test-session') session: string,
    @Body() dto: AnswerDto,
  ) {
    return this.attempts.answer(id, session, position, dto.choice);
  }
  @HttpCode(200)
  @Post('submit')
  submit(@Param('id') id: string, @Headers('x-test-session') session: string) {
    return this.attempts.submit(id, session);
  }
  @HttpCode(200)
  @Post('support')
  support(@Param('id') id: string, @Body() dto: SupportDto) {
    return this.attempts.support(id, dto.note);
  }
}
