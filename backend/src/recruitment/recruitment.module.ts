import { jwtSecret } from '../auth/jwt-secret.js';
import { EvaluationService } from './evaluation.service.js';
import { Module } from '@nestjs/common';
import { AssessmentModule } from '../assessment/assessment.module.js';
import { ResultsController } from '../assessment/results.controller.js';
import { ResultsService } from '../assessment/results.service.js';
import { JwtModule } from '@nestjs/jwt';
import { RecruitmentController } from './recruitment.controller.js';
import { RecruitmentService } from './recruitment.service.js';
import { CvCameraService } from './cv-camera.service.js';
import { ApiKeyGuard } from './guards/api-key.guard.js';
import { HrOrApiKeyGuard } from './guards/hr-or-api-key.guard.js';

@Module({
  imports: [
    AssessmentModule,
    JwtModule.register({
      secret: jwtSecret(),
      signOptions: { expiresIn: '7d' },
    }),
  ],
  // Results need the interview and rejection mails that live here.
  controllers: [RecruitmentController, ResultsController],
  providers: [
    EvaluationService,
    ResultsService,
    RecruitmentService,
    CvCameraService,
    ApiKeyGuard,
    HrOrApiKeyGuard,
  ],
  exports: [RecruitmentService],
})
export class RecruitmentModule {}
