import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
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
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { CertVisionService } from './cert-vision.service.js';

@Controller('training')
export class TrainingController {
  constructor(private readonly certVisionService: CertVisionService) {}

  @UseGuards(JwtAuthGuard)
  @Get('certifications')
  listCertifications(@Req() req: any) {
    return this.certVisionService.listCertifications(
      req.user?.id,
      req.user?.role || 'EMPLOYEE',
    );
  }

  @UseGuards(JwtAuthGuard)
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

  @UseGuards(JwtAuthGuard)
  @Patch('certifications/:id')
  updateCertification(
    @Param('id') id: string,
    @Req() req: any,
    @Body()
    body: {
      name?: string;
      issuer?: string;
      issueDate?: string;
      expirationDate?: string | null;
      credentialId?: string | null;
    },
  ) {
    return this.certVisionService.updateCertification(
      id,
      req.user?.id,
      req.user?.role || 'EMPLOYEE',
      body,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.HR, Role.MANAGER)
  @Post('certifications/:id/review')
  reviewCertification(
    @Param('id') id: string,
    @Body('decision') decision: 'APPROVED' | 'REJECTED',
  ) {
    if (decision !== 'APPROVED' && decision !== 'REJECTED') {
      throw new BadRequestException('Trạng thái duyệt phải là APPROVED hoặc REJECTED.');
    }
    return this.certVisionService.reviewCertification(id, decision);
  }

  @UseGuards(JwtAuthGuard)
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
}
