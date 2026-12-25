import { Module } from '@nestjs/common';
import { AssessmentController } from './assessment.controller.js';
import { QuestionBankService } from './question-bank.service.js';

@Module({
  controllers: [AssessmentController],
  providers: [QuestionBankService],
})
export class AssessmentModule {}
