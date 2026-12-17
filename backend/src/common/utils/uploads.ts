import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import { AppException } from '../errors/app.exception';

export const UPLOAD_ROOT = join(process.cwd(), 'uploads');

const IMAGE_SIGNATURES: { ext: string; test: (b: Buffer) => boolean }[] = [
  { ext: 'jpg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { ext: 'png', test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { ext: 'webp', test: (b) => b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP' },
];

const VIDEO_SIGNATURES: { ext: string; test: (b: Buffer) => boolean }[] = [
  // ISO base media (mp4 / mov): "ftyp" box at offset 4
  { ext: 'mp4', test: (b) => b.subarray(4, 8).toString() === 'ftyp' },
  // Matroska / WebM EBML header
  { ext: 'webm', test: (b) => b.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])) },
];

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 40 * 1024 * 1024;

/**
 * Stores an uploaded file under /uploads/<folder>. The type is decided from the
 * file's magic bytes, never from the client-supplied name or MIME type, and the
 * stored name is random so uploads cannot overwrite each other or escape the folder.
 */
export async function storeUpload(file: Express.Multer.File | undefined, folder: 'avatars' | 'products' | 'banners' | 'content', kind: 'image' | 'video' = 'image') {
  if (!file) throw new AppException('FILE_REQUIRED', kind === 'image' ? 'Choose an image to upload' : 'Choose a video to upload');
  const signatures = kind === 'image' ? IMAGE_SIGNATURES : VIDEO_SIGNATURES;
  const match = signatures.find((s) => s.test(file.buffer));
  if (!match) throw new AppException(kind === 'image' ? 'INVALID_IMAGE' : 'INVALID_VIDEO', kind === 'image' ? 'Upload a JPG, PNG or WebP image' : 'Upload an MP4 or WebM video');
  const dir = join(UPLOAD_ROOT, folder);
  await fs.mkdir(dir, { recursive: true });
  const name = `${randomUUID()}.${match.ext}`;
  await fs.writeFile(join(dir, name), file.buffer);
  return `/uploads/${folder}/${name}`;
}

/** Deletes a file previously returned by storeUpload; ignores anything outside /uploads. */
export async function removeUpload(url: string | null | undefined) {
  const m = url && /^\/uploads\/(avatars|products|banners|content)\/([0-9a-f-]{36}\.[a-z0-9]{3,4})$/.exec(url);
  if (m) await fs.rm(join(UPLOAD_ROOT, m[1], m[2]), { force: true });
}
