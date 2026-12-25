import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Role } from '@prisma/client';
import type { Response } from 'express';
import { memoryStorage } from 'multer';
import { basename, dirname } from 'node:path';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { AttemptService } from './attempt.service.js';
import {
  ApproveQuestionsDto,
  AttemptChangeDto,
  GenerateDto,
  JobTestDto,
  ProposalDto,
  QuestionDto,
  QuestionListDto,
  ReasonDto,
} from './dto/assessment.dto.js';
import { NoticeService } from './notice.service.js';
import { QuestionBankService } from './question-bank.service.js';

/** The question bank holds answer keys, so every route here is HR only. */
@Controller('assessment')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.HR, Role.MANAGER)
export class AssessmentController {
  constructor(
    private readonly bank: QuestionBankService,
    private readonly attempts: AttemptService,
    private readonly notices: NoticeService,
  ) {}

  @Header('Cache-Control', 'private, no-store')
  @Get('questions')
  list(@Query() query: QuestionListDto) {
    return this.bank.list(query);
  }
  @Post('questions')
  create(@Body() dto: QuestionDto, @CurrentUser('id') actorId: string) {
    return this.bank.create(dto, actorId);
  }
  @Post('questions/approve')
  approve(
    @Body() dto: ApproveQuestionsDto,
    @CurrentUser('id') actorId: string,
  ) {
    return this.bank.approve(dto.ids, new Date(dto.asOf), actorId);
  }
  @Post('questions/import')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 2 * 1024 * 1024, files: 1, fields: 1 },
    }),
  )
  importFile(
    @UploadedFile() file: Express.Multer.File,
    @Body('save') save: string,
    @CurrentUser('id') actorId: string,
  ) {
    if (!file?.size) throw new BadRequestException('Hãy chọn tệp câu hỏi.');
    return this.bank.importFile(file.buffer, save === 'true', actorId);
  }
  @Patch('questions/:id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: QuestionDto) {
    return this.bank.update(id, dto);
  }
  @Post('questions/:id/retire')
  retire(@Param('id', ParseUUIDPipe) id: string) {
    return this.bank.retire(id);
  }

  @Get('generation')
  generation() {
    return this.bank.progress();
  }
  @Post('generation')
  generate(@Body() dto: GenerateDto, @CurrentUser('id') actorId: string) {
    return this.bank.generate(dto, actorId);
  }
  @Post('generation/stop')
  stop() {
    return this.bank.stop();
  }

  @Header('Cache-Control', 'private, no-store')
  @Get('jobs')
  jobs() {
    return this.bank.jobs();
  }
  @Post('jobs/:id/analysis')
  analyse(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') actorId: string,
  ) {
    return this.bank.analyse(id, actorId);
  }
  /** Only calculates: nothing is saved until HR confirms the table. */
  @HttpCode(200)
  @Post('blueprint')
  propose(@Body() dto: ProposalDto) {
    return this.bank.propose(dto);
  }
  @Put('jobs/:id/test')
  saveJobTest(
    @Param('id') id: string,
    @Body() dto: JobTestDto,
    @CurrentUser('id') actorId: string,
  ) {
    return this.bank.saveJobTest(id, dto, actorId);
  }

  @Header('Cache-Control', 'private, no-store')
  @Get('candidates/:id/attempts')
  listAttempts(@Param('id') id: string) {
    return this.attempts.list(id);
  }
  @Post('candidates/:id/attempts')
  invite(
    @Param('id') id: string,
    @Body() dto: ReasonDto,
    @CurrentUser('id') actorId: string,
  ) {
    return this.attempts.invite(id, dto.reason, actorId);
  }
  @Get('attempts/:id/photos/:photo')
  async attemptPhoto(
    @Param('id') id: string,
    @Param('photo') photo: string,
    @Res() res: Response,
  ) {
    const file = await this.attempts.photo(id, photo);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(basename(file), { root: dirname(file), cacheControl: false });
  }
  @Post('attempts/:id/changes')
  changeAttempt(
    @Param('id') id: string,
    @Body() dto: AttemptChangeDto,
    @CurrentUser('id') actorId: string,
  ) {
    return this.attempts.change(id, dto, actorId);
  }
  @Post('attempts/:id/remind')
  remind(@Param('id', ParseUUIDPipe) id: string) {
    return this.notices.remind(id);
  }
  @Post('notices/:id/resend')
  resend(@Param('id', ParseUUIDPipe) id: string) {
    return this.notices.resend(id);
  }
}
