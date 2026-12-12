import {
  BadRequestException,
  ForbiddenException,
  forwardRef,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import 'multer';
import type { JwtUserPayload } from '../auth/decorators/auth.decorators.js';
import { QueueService } from '../realtime/queue.service.js';
import { TicketsService } from '../tickets/tickets.service.js';

export type AttachmentRecord = {
  id: string;
  ticketId: string;
  uploaderId: string;
  originalName: string;
  storedName: string;
  mimeType: string;
  size: number;
  storagePath: string;
  createdAt: string;
};

@Injectable()
export class AttachmentsService {
  private readonly attachmentsByTicket = new Map<string, AttachmentRecord[]>();
  private readonly uploadDir: string;

  constructor(
    private readonly ticketsService: TicketsService,
    configService: ConfigService,
    @Optional()
    @Inject(forwardRef(() => QueueService))
    private readonly queueService?: QueueService,
  ) {
    const configuredDir = configService.get<string>('UPLOAD_DIR', 'uploads');
    this.uploadDir = path.resolve(process.cwd(), configuredDir);
    fs.mkdirSync(this.uploadDir, { recursive: true });
  }

  getUploadDir(): string {
    return this.uploadDir;
  }

  create(
    ticketId: string,
    file: Express.Multer.File,
    currentUser: JwtUserPayload,
  ): AttachmentRecord {
    if (!file) {
      throw new BadRequestException('File is required (field name: "file")');
    }

    try {
      this.ticketsService.findOne(ticketId, currentUser);
    } catch (err) {
      this.safeUnlink(file.path);
      throw err;
    }

    const record: AttachmentRecord = {
      id: randomUUID(),
      ticketId,
      uploaderId: currentUser.sub,
      originalName: file.originalname,
      storedName: file.filename,
      mimeType: file.mimetype,
      size: file.size,
      storagePath: file.path,
      createdAt: new Date().toISOString(),
    };

    const existing = this.attachmentsByTicket.get(ticketId) ?? [];
    existing.push(record);
    this.attachmentsByTicket.set(ticketId, existing);

    this.queueService?.enqueue('ATTACHMENT_ADDED', {
      ticketId,
      attachmentId: record.id,
      uploaderId: record.uploaderId,
      originalName: record.originalName,
      mimeType: record.mimeType,
      size: record.size,
    });

    return this.sanitize(record);
  }

  findAllByTicket(
    ticketId: string,
    currentUser: JwtUserPayload,
  ): AttachmentRecord[] {
    this.ticketsService.findOne(ticketId, currentUser);
    const list = this.attachmentsByTicket.get(ticketId) ?? [];
    return list.map((item) => this.sanitize(item));
  }

  getDownloadInfo(
    ticketId: string,
    attachmentId: string,
    currentUser: JwtUserPayload,
  ): AttachmentRecord {
    this.ticketsService.findOne(ticketId, currentUser);

    const list = this.attachmentsByTicket.get(ticketId) ?? [];
    const record = list.find((a) => a.id === attachmentId);
    if (!record || !fs.existsSync(record.storagePath)) {
      throw new NotFoundException(
        `Attachment ${attachmentId} not found on ticket ${ticketId}`,
      );
    }

    return record;
  }

  remove(
    ticketId: string,
    attachmentId: string,
    currentUser: JwtUserPayload,
  ): { deleted: boolean; id: string } {
    this.ticketsService.findOne(ticketId, currentUser);

    const list = this.attachmentsByTicket.get(ticketId) ?? [];
    const index = list.findIndex((a) => a.id === attachmentId);
    if (index === -1) {
      throw new NotFoundException(
        `Attachment ${attachmentId} not found on ticket ${ticketId}`,
      );
    }

    const target = list[index];
    const isStaff = currentUser.role === 'ADMIN' || currentUser.role === 'AGENT';
    if (!isStaff && target.uploaderId !== currentUser.sub) {
      throw new ForbiddenException('Cannot delete another user’s attachment');
    }

    list.splice(index, 1);
    this.attachmentsByTicket.set(ticketId, list);
    this.safeUnlink(target.storagePath);

    return { deleted: true, id: attachmentId };
  }

  private sanitize(record: AttachmentRecord): AttachmentRecord {
    return {
      ...record,
      storagePath: path.basename(record.storagePath),
    };
  }

  private safeUnlink(filePath: string): void {
    try {
      if (filePath && fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch {
      // Ignore cleanup failures
    }
  }
}