import {
  BadRequestException,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { diskStorage } from 'multer';
import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  CurrentUser,
  type JwtUserPayload,
} from '../auth/decorators/auth.decorators.js';
import { AttachmentsService } from './attachments.service.js';

const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/json',
]);

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

@ApiTags('Attachments')
@ApiBearerAuth()
@Controller('tickets/:ticketId/attachments')
export class AttachmentsController {
  constructor(private readonly attachmentsService: AttachmentsService) {}

  @Post()
  @ApiOperation({ summary: 'Upload an attachment to a ticket' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: { type: 'string', format: 'binary' },
      },
      required: ['file'],
    },
  })
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: (_req, _file, cb) => {
          const uploadDir = path.resolve(
            process.cwd(),
            process.env.UPLOAD_DIR || 'uploads',
          );
          fs.mkdirSync(uploadDir, { recursive: true });
          cb(null, uploadDir);
        },
        filename: (_req, file, cb) => {
          const safeExt = path
            .extname(file.originalname)
            .replace(/[^a-zA-Z0-9.]/g, '');
          cb(null, `${randomUUID()}${safeExt}`);
        },
      }),
      limits: { fileSize: MAX_FILE_SIZE_BYTES },
      fileFilter: (_req, file, cb) => {
        if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
          return cb(
            new BadRequestException(`Unsupported file type: ${file.mimetype}`),
            false,
          );
        }
        cb(null, true);
      },
    }),
  )
  upload(
    @Param('ticketId') ticketId: string,
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() user: JwtUserPayload,
  ) {
    return this.attachmentsService.create(ticketId, file, user);
  }

  @Get()
  @ApiOperation({ summary: 'List attachments on a ticket' })
  findAll(
    @Param('ticketId') ticketId: string,
    @CurrentUser() user: JwtUserPayload,
  ) {
    return this.attachmentsService.findAllByTicket(ticketId, user);
  }

  @Get(':attachmentId/download')
  @ApiOperation({ summary: 'Download a ticket attachment' })
  async download(
    @Param('ticketId') ticketId: string,
    @Param('attachmentId') attachmentId: string,
    @CurrentUser() user: JwtUserPayload,
    @Res() res: Response,
  ) {
    const record = await this.attachmentsService.getDownloadInfo(
      ticketId,
      attachmentId,
      user,
    );
    res.download(record.storagePath, record.originalName);
  }

  @Delete(':attachmentId')
  @ApiOperation({ summary: 'Delete a ticket attachment' })
  remove(
    @Param('ticketId') ticketId: string,
    @Param('attachmentId') attachmentId: string,
    @CurrentUser() user: JwtUserPayload,
  ) {
    return this.attachmentsService.remove(ticketId, attachmentId, user);
  }
}