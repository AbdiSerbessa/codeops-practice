import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AttachmentsService } from '../../src/attachments/attachments.service.js';
import type { JwtUserPayload } from '../../src/auth/decorators/auth.decorators.js';
import type { AppDb } from '../../src/db/db.module.js';
import type { TicketsService } from '../../src/tickets/tickets.service.js';

describe('AttachmentsService (unit)', () => {
  let service: AttachmentsService;
  let tempUploadDir: string;

  const customerUser: JwtUserPayload = {
    sub: 'user-1',
    email: 'customer@smartdesk.local',
    role: 'CUSTOMER',
  };

  beforeEach(() => {
    tempUploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'smartdesk-unit-att-'));
    const dbMock = {
      insert: vi.fn(() => ({
        values: vi.fn((vals: Record<string, unknown>) => ({
          returning: vi.fn(async () => [
            {
              id: vals.id ?? '11111111-1111-1111-1111-111111111111',
              ticketId: vals.ticketId ?? 'ticket-1',
              uploaderId: vals.uploaderId ?? customerUser.sub,
              fileName: vals.fileName ?? 'proof.png',
              mimeType: vals.mimeType ?? 'image/png',
              sizeBytes: vals.sizeBytes ?? 100,
              storagePath: vals.storagePath ?? path.join(tempUploadDir, 'proof.png'),
              createdAt: vals.createdAt ?? new Date(),
            },
          ]),
        })),
      })),
    };

    const ticketsServiceMock = {
      findOne: vi.fn(async () => ({ id: 'ticket-1', requesterId: 'user-1' })),
    };

    const configService = new ConfigService({
      UPLOAD_DIR: tempUploadDir,
      MAX_UPLOAD_BYTES: 1024 * 1024,
    });

    service = new AttachmentsService(
      dbMock as unknown as AppDb,
      ticketsServiceMock as unknown as TicketsService,
      configService,
    );
  });

  afterEach(() => {
    fs.rmSync(tempUploadDir, { recursive: true, force: true });
  });

  it('processes a valid PNG image with sharp and saves it to storage', async () => {
    const pngBuffer = await sharp({
      create: {
        width: 100,
        height: 60,
        channels: 4,
        background: { r: 20, g: 110, b: 210, alpha: 1 },
      },
    })
      .png()
      .toBuffer();

    const record = await service.create(
      'ticket-1',
      {
        originalname: 'proof.png',
        mimetype: 'image/png',
        size: pngBuffer.byteLength,
        buffer: pngBuffer,
      } as Express.Multer.File,
      customerUser,
    );

    expect(record.mimeType).toBe('image/png');
    expect(record.storedName).toMatch(/\.png$/);
    expect(fs.existsSync(path.join(tempUploadDir, record.storedName))).toBe(true);
  });

  it('rejects a spoofed file that does not match image magic bytes', async () => {
    const spoofed = Buffer.from('plain text disguised as a png', 'utf8');

    await expect(
      service.create(
        'ticket-1',
        {
          originalname: 'spoofed.png',
          mimetype: 'image/png',
          size: spoofed.byteLength,
          buffer: spoofed,
        } as Express.Multer.File,
        customerUser,
      ),
    ).rejects.toThrow(BadRequestException);
  });
});