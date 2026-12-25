import { NotFoundException } from '@nestjs/common';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

function folder(attemptId: string) {
  if (!/^[a-f0-9-]{36}$/i.test(attemptId)) throw new NotFoundException();
  return join(process.cwd(), 'uploads', 'tests', attemptId);
}
export function photoFile(attemptId: string, photoId: string) {
  if (!/^[a-f0-9-]{36}$/i.test(photoId)) throw new NotFoundException();
  return join(folder(attemptId), photoId + '.jpg');
}
export async function savePhoto(
  attemptId: string,
  photoId: string,
  data: Buffer,
) {
  await mkdir(folder(attemptId), { recursive: true, mode: 0o700 });
  await writeFile(photoFile(attemptId, photoId), data, {
    flag: 'wx',
    mode: 0o600,
  });
}
export const removePhoto = (attemptId: string, photoId: string) =>
  rm(photoFile(attemptId, photoId), { force: true });
export const removePhotos = (attemptId: string) =>
  rm(folder(attemptId), { recursive: true, force: true });
