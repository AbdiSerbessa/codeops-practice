export const STORAGE_SERVICE = Symbol('STORAGE_SERVICE');

export interface StoredImageVariant {
  key: string;
  width: number;
  height: number;
  bytes: number;
}

export interface StorageService {
  put(key: string, buffer: Buffer, contentType?: string): Promise<void>;
  delete(key: string): Promise<void>;
  resolvePath(key: string): string;
}