import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';

export interface ProcessedImagePair {
  imageKey: string;
  thumbnailKey: string;
  mainBuffer: Buffer;
  thumbBuffer: Buffer;
}

type DetectedImageType = 'jpeg' | 'png' | 'webp';

@Injectable()
export class ImageProcessorService {
  detectMagicType(buffer: Buffer): DetectedImageType {
    if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
      throw new UnprocessableEntityException('Invalid or empty image buffer');
    }

    // JPEG: FF D8 FF
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
      return 'jpeg';
    }

    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    ) {
      return 'png';
    }

    // WebP: RIFF (4 bytes) + size (4 bytes) + WEBP (4 bytes)
    if (
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      return 'webp';
    }

    throw new UnprocessableEntityException(
      'Unsupported or disguised file content (magic-number check failed)',
    );
  }

  async processToWebpPair(
    buffer: Buffer,
    folder: 'restaurants' | 'dishes',
  ): Promise<ProcessedImagePair> {
    this.detectMagicType(buffer);

    let mainBuffer: Buffer;
    let thumbBuffer: Buffer;

    try {
      // Omitting .withMetadata() strips EXIF/GPS and orientation tags by default in sharp
      mainBuffer = await sharp(buffer, { failOn: 'error' })
        .resize(1200, 800, { fit: 'cover' })
        .webp({ quality: 82 })
        .toBuffer();

      thumbBuffer = await sharp(buffer, { failOn: 'error' })
        .resize(320, 240, { fit: 'cover' })
        .webp({ quality: 75 })
        .toBuffer();
    } catch {
      throw new UnprocessableEntityException('Corrupted or non-image file payload');
    }

    const id = randomUUID();
    return {
      imageKey: `${folder}/${id}.webp`,
      thumbnailKey: `${folder}/${id}-thumb.webp`,
      mainBuffer,
      thumbBuffer,
    };
  }
}