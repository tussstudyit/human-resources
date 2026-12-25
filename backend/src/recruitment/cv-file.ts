import { NotFoundException } from '@nestjs/common';
import { constants } from 'node:fs';
import { lstat, open } from 'node:fs/promises';
import { join } from 'node:path';

export async function openCv(filename: string) {
  // Only accept stored PDF names, never reinterpret a path as another CV.
  if (!/^[a-z0-9_-][a-z0-9_.-]*\.pdf$/i.test(filename))
    throw new NotFoundException('CV file not found');
  const dir = join(process.cwd(), 'uploads', 'cv');
  const file = join(dir, filename);
  try {
    if (!(await lstat(dir)).isDirectory()) throw new Error();
    const before = await lstat(file);
    if (!before.isFile()) throw new Error();
    const handle = await open(
      file,
      constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0),
    );
    try {
      const after = await handle.stat();
      if (
        !after.isFile() ||
        before.dev !== after.dev ||
        before.ino !== after.ino
      )
        throw new Error();
      return handle;
    } catch (err) {
      await handle.close();
      throw err;
    }
  } catch {
    throw new NotFoundException('CV file not found');
  }
}
