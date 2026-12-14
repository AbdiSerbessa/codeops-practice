// src/attachments/attachments.service.ts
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
import sharp from 'sharp';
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

type DetectedFileKind =
  | {
      kind: 'image';
      mimeType: 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp';
      ext: '.png' | '.jpg' | '.gif' | '.webp';
    }
  | { kind: 'pdf'; mimeType: 'application/pdf'; ext: '.pdf' }
  | {
      kind: 'text';
      mimeType: 'text/plain' | 'text/csv' | 'application/json';
      ext: '.txt' | '.csv' | '.json';
    };

const DEFAULT_MAX_BYTES = 5 * 1024 * 1024; // 5 MB

@Injectable()
export class AttachmentsService {
  private readonly attachmentsByTicket = new Map<string, AttachmentRecord[]>();
  private readonly uploadDir: string;
  private readonly maxBytes: number;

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

    const configuredMax = Number(
      configService.get<number>('MAX_UPLOAD_BYTES', DEFAULT_MAX_BYTES),
    );
    this.maxBytes =
      Number.isFinite(configuredMax) && configuredMax > 0
        ? configuredMax
        : DEFAULT_MAX_BYTES;
  }

  getUploadDir(): string {
    return this.uploadDir;
  }

  async create(
    ticketId: string,
    file: Express.Multer.File,
    currentUser: JwtUserPayload,
  ): Promise<AttachmentRecord> {
    if (!file) {
      throw new BadRequestException('File is required (field name: "file")');
    }

    try {
      await this.ticketsService.findOne(ticketId, currentUser);

      const rawBuffer = await this.readUploadedBuffer(file);
      if (rawBuffer.byteLength === 0) {
        throw new BadRequestException('Uploaded file is empty');
      }
      if (rawBuffer.byteLength > this.maxBytes) {
        throw new BadRequestException(
          `File exceeds maximum allowed size of ${this.maxBytes} bytes`,
        );
      }

      const detected = this.detectContent(rawBuffer, file.mimetype);
      if (!detected) {
        throw new BadRequestException(
          'Unsupported or invalid file content/signature',
        );
      }

      const finalBuffer =
        detected.kind === 'image'
          ? await this.processImageWithSharp(rawBuffer, detected.mimeType)
          : rawBuffer;

      if (finalBuffer.byteLength > this.maxBytes) {
        throw new BadRequestException(
          `Processed file exceeds maximum allowed size of ${this.maxBytes} bytes`,
        );
      }

      const storedName = `${randomUUID()}${detected.ext}`;
      const finalPath = path.join(this.uploadDir, storedName);
      await fs.promises.writeFile(finalPath, finalBuffer);

      if (file.path && path.resolve(file.path) !== path.resolve(finalPath)) {
        this.safeUnlink(file.path);
      }

      const record: AttachmentRecord = {
        id: randomUUID(),
        ticketId,
        uploaderId: currentUser.sub,
        originalName: path.basename(file.originalname),
        storedName,
        mimeType: detected.mimeType,
        size: finalBuffer.byteLength,
        storagePath: finalPath,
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
    } catch (err) {
      if (file.path) {
        this.safeUnlink(file.path);
      }
      throw err;
    }
  }

  async findAllByTicket(
    ticketId: string,
    currentUser: JwtUserPayload,
  ): Promise<AttachmentRecord[]> {
    await this.ticketsService.findOne(ticketId, currentUser);
    const list = this.attachmentsByTicket.get(ticketId) ?? [];
    return list.map((item) => this.sanitize(item));
  }

  async getDownloadInfo(
    ticketId: string,
    attachmentId: string,
    currentUser: JwtUserPayload,
  ): Promise<AttachmentRecord> {
    await this.ticketsService.findOne(ticketId, currentUser);

    const list = this.attachmentsByTicket.get(ticketId) ?? [];
    const record = list.find((a) => a.id === attachmentId);
    if (!record || !fs.existsSync(record.storagePath)) {
      throw new NotFoundException(
        `Attachment ${attachmentId} not found on ticket ${ticketId}`,
      );
    }

    return record;
  }

  async remove(
    ticketId: string,
    attachmentId: string,
    currentUser: JwtUserPayload,
  ): Promise<{ deleted: boolean; id: string }> {
    await this.ticketsService.findOne(ticketId, currentUser);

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

  private async readUploadedBuffer(file: Express.Multer.File): Promise<Buffer> {
    if (file.buffer && Buffer.isBuffer(file.buffer)) {
      return file.buffer;
    }
    if (file.path) {
      return fs.promises.readFile(file.path);
    }
    throw new BadRequestException('Uploaded file content is unavailable');
  }

  private detectContent(
    buf: Buffer,
    declaredMime: string,
  ): DetectedFileKind | null {
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
      buf.length >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    ) {
      return { kind: 'image', mimeType: 'image/png', ext: '.png' };
    }

    // JPEG: FF D8 FF
    if (
      buf.length >= 3 &&
      buf[0] === 0xff &&
      buf[1] === 0xd8 &&
      buf[2] === 0xff
    ) {
      return { kind: 'image', mimeType: 'image/jpeg', ext: '.jpg' };
    }

    // GIF: GIF87a or GIF89a
    if (buf.length >= 6) {
      const header6 = buf.subarray(0, 6).toString('ascii');
      if (header6 === 'GIF87a' || header6 === 'GIF89a') {
        return { kind: 'image', mimeType: 'image/gif', ext: '.gif' };
      }
    }

    // WebP: RIFF....WEBP
    if (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      return { kind: 'image', mimeType: 'image/webp', ext: '.webp' };
    }

    // PDF: %PDF-
    if (buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-') {
      return { kind: 'pdf', mimeType: 'application/pdf', ext: '.pdf' };
    }

    // Safe UTF-8 text / CSV / JSON (no binary NUL bytes)
    if (
      declaredMime === 'text/plain' ||
      declaredMime === 'text/csv' ||
      declaredMime === 'application/json'
    ) {
      if (buf.includes(0x00)) {
        return null;
      }
      const text = buf.toString('utf8');
      if (text.includes('\ufffd')) {
        return null;
      }
      if (declaredMime === 'application/json') {
        try {
          JSON.parse(text);
        } catch {
          return null;
        }
        return { kind: 'text', mimeType: 'application/json', ext: '.json' };
      }
      if (declaredMime === 'text/csv') {
        return { kind: 'text', mimeType: 'text/csv', ext: '.csv' };
      }
      return { kind: 'text', mimeType: 'text/plain', ext: '.txt' };
    }

    return null;
  }

  private async processImageWithSharp(
    buffer: Buffer,
    mimeType: 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp',
  ): Promise<Buffer> {
    try {
      const pipeline = sharp(buffer, {
        failOn: 'error',
        limitInputPixels: 40_000_000,
      }).resize({
        width: 2048,
        height: 2048,
        fit: 'inside',
        withoutEnlargement: true,
      });

      if (mimeType === 'image/png') {
        return await pipeline.png({ compressionLevel: 8 }).toBuffer();
      }
      if (mimeType === 'image/jpeg') {
        return await pipeline.jpeg({ quality: 85, mozjpeg: true }).toBuffer();
      }
      if (mimeType === 'image/webp') {
        return await pipeline.webp({ quality: 85 }).toBuffer();
      }
      return await pipeline.gif().toBuffer();
    } catch {
      throw new BadRequestException('Corrupted or unsupported image content');
    }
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