import { Module } from '@nestjs/common';
import { AssessmentController } from './assessment.controller.js';
import { AttemptService } from './attempt.service.js';
import { NoticeController } from './notice.controller.js';
import { NoticeService } from './notice.service.js';
import { QuestionBankService } from './question-bank.service.js';
import { TestController } from './test.controller.js';

@Module({
  controllers: [AssessmentController, TestController, NoticeController],
  providers: [AttemptService, NoticeService, QuestionBankService],
  exports: [QuestionBankService],
})
export class AssessmentModule {}
