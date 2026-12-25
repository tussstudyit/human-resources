import {
  Body,
  Controller,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { ApiKeyGuard } from '../recruitment/guards/api-key.guard.js';
import { NoticeClaimDto, NoticeResultDto } from './dto/assessment.dto.js';
import { NoticeService } from './notice.service.js';

/** Called by the n8n workflow that mails candidates. */
@SkipThrottle()
@UseGuards(ApiKeyGuard)
@Controller('assessment/notices')
export class NoticeController {
  constructor(private readonly notices: NoticeService) {}

  @HttpCode(200)
  @Post(':id/claim')
  claim(@Param('id', ParseUUIDPipe) id: string, @Body() dto: NoticeClaimDto) {
    return this.notices.claim(id, dto.token);
  }
  @HttpCode(200)
  @Post(':id/result')
  result(@Param('id', ParseUUIDPipe) id: string, @Body() dto: NoticeResultDto) {
    return this.notices.result(id, dto.token, dto.status);
  }
}
