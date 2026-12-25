import { Module } from '@nestjs/common';
import { TrainingService } from './training.service.js';
import { TrainingController } from './training.controller.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { AiModule } from '../ai/ai.module.js';
import { CertVisionService } from './cert-vision.service.js';

@Module({
  imports: [PrismaModule, AiModule],
  providers: [TrainingService, CertVisionService],
  controllers: [TrainingController],
  exports: [TrainingService, CertVisionService],
})
export class TrainingModule {}
