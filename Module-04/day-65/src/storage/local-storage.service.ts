import { BadRequestException, Injectable } from '@nestjs/common';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, normalize, relative, resolve } from 'node:path';
import type { StorageService } from './storage.service.js';

@Injectable()
export class LocalStorageService implements StorageService {
  private readonly rootDir: string;

  constructor() {
    const configured = process.env.UPLOAD_STORAGE_DIR ?? join(process.cwd(), 'uploads');
    this.rootDir = resolve(configured);
  }

  resolvePath(key: string): string {
    const cleanedKey = key.replace(/^\/+/, '');
    if (!cleanedKey || cleanedKey.includes('\0') || isAbsolute(cleanedKey)) {
      throw new BadRequestException('Invalid storage key');
    }

    const normalizedKey = normalize(cleanedKey);
    const targetPath = resolve(this.rootDir, normalizedKey);
    const rel = relative(this.rootDir, targetPath);

    if (!rel || rel.startsWith('..') || isAbsolute(rel)) {
      throw new BadRequestException('Storage key escapes root directory');
    }

    return targetPath;
  }

  async put(key: string, buffer: Buffer): Promise<void> {
    const filePath = this.resolvePath(key);
    await mkdir(dirname(filePath), { recursive: true });
    await writeFile(filePath, buffer);
  }

  async delete(key: string): Promise<void> {
    const filePath = this.resolvePath(key);
    await rm(filePath, { force: true });
  }
}