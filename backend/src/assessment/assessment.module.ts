import { Module } from '@nestjs/common';
import { AssessmentController } from './assessment.controller.js';
import { AttemptService } from './attempt.service.js';
import { QuestionBankService } from './question-bank.service.js';
import { TestController } from './test.controller.js';

@Module({
  controllers: [AssessmentController, TestController],
  providers: [AttemptService, QuestionBankService],
  exports: [AttemptService],
})
export class AssessmentModule {}
