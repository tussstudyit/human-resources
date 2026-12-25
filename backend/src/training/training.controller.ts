import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import type { Response } from 'express';
import { createReadStream } from 'node:fs';
import { Role } from '@prisma/client';
import { TrainingService } from './training.service.js';
import { CertVisionService } from './cert-vision.service.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';

@Controller('training')
@UseGuards(JwtAuthGuard)
export class TrainingController {
  constructor(
    private readonly trainingService: TrainingService,
    private readonly certVisionService: CertVisionService,
  ) {}

  // ===================== SKILLS =====================

  @Get('skills')
  listSkills(@CurrentUser() user: any, @Query('userId') userId?: string) {
    return this.trainingService.listSkills(user, userId);
  }

  @Post('skills')
  @UseGuards(RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  createSkill(@CurrentUser() user: any, @Body() body: any) {
    return this.trainingService.createSkill(user, body);
  }

  @Patch('skills/:id')
  updateSkill(
    @Param('id') id: string,
    @CurrentUser() user: any,
    @Body() body: any,
  ) {
    return this.trainingService.updateSkill(id, user, body);
  }

  @Delete('skills/:id')
  @UseGuards(RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  deleteSkill(@Param('id') id: string, @CurrentUser() user: any) {
    return this.trainingService.deleteSkill(id, user);
  }

  @Post('skills/seed')
  @UseGuards(RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  seedSkills(@CurrentUser() user: any, @Body() body?: { userId?: string }) {
    return this.trainingService.seedDefaultSkills(user, body?.userId);
  }

  // ===================== CERTIFICATIONS =====================

  @Get('certifications')
  listCertifications(
    @CurrentUser() user: any,
    @Query('userId') userId?: string,
  ) {
    return this.trainingService.listCertifications(user, userId);
  }

  @Post('certifications')
  createCertification(@CurrentUser() user: any, @Body() body: any) {
    return this.trainingService.createCertification(user, body);
  }

  @Post('certifications/scan-camera')
  @UseInterceptors(
    FileInterceptor('image', {
      storage: memoryStorage(),
      limits: { fileSize: 10 * 1024 * 1024 },
      fileFilter: (_req, file, cb) => {
        if (!file.mimetype.startsWith('image/')) {
          return cb(
            new BadRequestException('Chỉ chấp nhận tệp ảnh chứng chỉ'),
            false,
          );
        }
        cb(null, true);
      },
    }),
  )
  scanCertificateCamera(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Req() req: any,
    @Body()
    body: {
      name?: string;
      issuer?: string;
      issueDate?: string;
      expirationDate?: string;
      credentialId?: string;
      ocrText?: string;
    },
  ) {
    if (!file) {
      throw new BadRequestException(
        'Vui lòng chụp hoặc tải lên ảnh chứng chỉ.',
      );
    }

    return this.certVisionService.scanAndCreateCertification({
      file: {
        buffer: file.buffer,
        mimetype: file.mimetype,
        originalname: file.originalname,
      },
      userId: req.user?.id,
      userEmail: req.user?.email || 'employee@upcareer.vn',
      userFullName: req.user?.fullName || req.user?.email || 'Nhân sự UpCareer',
      overrides: body,
    });
  }

  @Patch('certifications/:id')
  updateCertification(
    @Param('id') id: string,
    @CurrentUser() user: any,
    @Body() body: any,
  ) {
    return this.trainingService.updateCertification(id, user, body);
  }

  @Delete('certifications/:id')
  deleteCertification(@Param('id') id: string, @CurrentUser() user: any) {
    return this.trainingService.deleteCertification(id, user);
  }

  @Post('certifications/seed')
  @UseGuards(RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  seedCertifications(
    @CurrentUser() user: any,
    @Body() body?: { userId?: string },
  ) {
    return this.trainingService.seedDefaultCertifications(user, body?.userId);
  }

  @Post('certifications/:id/ai-reminder')
  @UseGuards(RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  createCertReminder(@Param('id') id: string) {
    return this.trainingService.createCertExpiryReminderProposal(id);
  }

  @Post('certifications/:id/review')
  @UseGuards(RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  reviewCertification(
    @Param('id') id: string,
    @Body('decision') decision: 'APPROVED' | 'REJECTED',
  ) {
    if (decision !== 'APPROVED' && decision !== 'REJECTED') {
      throw new BadRequestException(
        'Trạng thái duyệt phải là APPROVED hoặc REJECTED.',
      );
    }
    return this.certVisionService.reviewCertification(id, decision);
  }

  @Get('certifications/:id/image')
  async getCertificateImage(@Param('id') id: string, @Res() res: Response) {
    const { filePath, mimetype, filename } =
      await this.certVisionService.getCertificateImageInfo(id);

    res.setHeader('Content-Type', mimetype);
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    const stream = createReadStream(filePath);
    stream.on('error', () => {
      if (!res.headersSent) {
        res.status(500).json({ message: 'Lỗi đọc ảnh chứng chỉ' });
      }
    });
    stream.pipe(res);
  }

  // ===================== TRAINING ROI (HR / MANAGER ONLY) =====================

  @Get('roi')
  @UseGuards(RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  listTrainingRoi(@CurrentUser() user: any, @Query('userId') userId?: string) {
    return this.trainingService.listTrainingRoi(user, userId);
  }

  @Post('roi')
  @UseGuards(RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  createTrainingRoi(@CurrentUser() user: any, @Body() body: any) {
    return this.trainingService.createTrainingRoi(user, body);
  }

  @Patch('roi/:id')
  @UseGuards(RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  updateTrainingRoi(@Param('id') id: string, @Body() body: any) {
    return this.trainingService.updateTrainingRoi(id, body);
  }

  @Delete('roi/:id')
  @UseGuards(RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  deleteTrainingRoi(@Param('id') id: string) {
    return this.trainingService.deleteTrainingRoi(id);
  }

  @Post('roi/seed')
  @UseGuards(RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  seedTrainingRoi(@CurrentUser() user: any) {
    return this.trainingService.seedDefaultTrainingRoi(user);
  }

  // ===================== AI SKILL GAP & ROI ROADMAP =====================

  @Post('ai-roadmap')
  generateAiRoadmap(
    @CurrentUser() user: any,
    @Body() body?: { userId?: string; createProposals?: boolean },
  ) {
    return this.trainingService.generateAiRoadmap(user, body || {});
  }
}
