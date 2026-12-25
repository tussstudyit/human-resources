import { Module } from '@nestjs/common';
import { TrainingService } from './training.service.js';
import { TrainingController } from './training.controller.js';
import { CertVisionService } from './cert-vision.service.js';

@Module({
  providers: [TrainingService, CertVisionService],
  controllers: [TrainingController],
  exports: [TrainingService, CertVisionService],
})
export class TrainingModule {}
