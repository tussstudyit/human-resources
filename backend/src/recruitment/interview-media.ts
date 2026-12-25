import {
  BadRequestException,
  ServiceUnavailableException,
  NotFoundException,
  Injectable,
  type ExecutionContext,
  type CanActivate,
} from '@nestjs/common';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { join } from 'node:path';
import { mkdir, writeFile, rm, unlink } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { verifyAction } from './action-links.js';

@Injectable()
export class TrackingGuard implements CanActivate {
  canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest();
    verifyAction(req.headers['x-tracking-token'], req.params.id, 'track');
    return true;
  }
}

export function parseMetrics(raw: string) {
  const invalid = new BadRequestException('Dữ liệu camera không hợp lệ.');
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    throw invalid;
  }
  const { samples, forward, stable, absent, multiple } = data ?? {};
  if (
    data?.consent !== true ||
    data?.blink !== true ||
    data?.lightingOk !== true ||
    ![samples, forward, stable, absent, multiple].every(
      (n) => Number.isInteger(n) && n >= 0 && n <= 10000,
    ) ||
    samples < 10 ||
    Math.max(forward, stable) + absent + multiple > samples
  )
    throw invalid;
  return {
    version: 1,
    samples,
    forward,
    stable,
    absent,
    multiple,
    blink: true,
    consent: true,
  };
}
export function folder(id: string) {
  if (!/^[a-f0-9-]{36}$/i.test(id)) throw new NotFoundException();
  return join(process.cwd(), 'uploads', 'interviews', id);
}
export async function removeClip(id: string) {
  await rm(folder(id), { recursive: true, force: true });
}
const run = promisify(execFile);
async function convert(args: string[]) {
  return run('ffmpeg', ['-nostdin', '-v', 'error', '-threads', '2', ...args], {
    timeout: 90000,
    windowsHide: true,
  });
}
export async function prepareClip(buffer: Buffer, raw: string) {
  const { id, metrics, duration } = await convertClip(buffer, raw, {
    min: 30,
    max: 60,
    slack: 0.5,
    message: 'Video cần đủ âm thanh và hình ảnh trong 30–60 giây.',
  });
  return {
    id,
    summaryNote: JSON.stringify({ ...metrics, duration: Math.round(duration) }),
  };
}
/** Seconds. Anything past max + 2 is cut, so slack only covers recorder drift. */
type ClipLimits = { min: number; max: number; slack: number; message: string };
export async function convertClip(
  buffer: Buffer,
  raw: string,
  limits: ClipLimits,
) {
  const metrics = parseMetrics(raw);
  if (!buffer || buffer.length < 16) throw new BadRequestException();
  const webm = buffer.readUInt32BE(0) === 0x1a45dfa3;
  if (!buffer || (!webm && buffer.toString('ascii', 4, 8) !== 'ftyp'))
    throw new BadRequestException('Cần video WebM hoặc MP4.');
  const id = randomUUID(),
    dir = folder(id),
    input = join(dir, 'source'),
    video = join(dir, 'intro.mp4');
  await mkdir(dir, { recursive: true, mode: 0o700 });
  try {
    await writeFile(input, buffer, { flag: 'wx', mode: 0o600 });
    await convert([
      '-protocol_whitelist',
      'file',
      '-f',
      webm ? 'matroska' : 'mov',
      '-i',
      input,
      '-map',
      '0:v:0',
      '-map',
      '0:a:0',
      '-t',
      String(limits.max + 2),
      '-vf',
      'scale=640:480:force_original_aspect_ratio=decrease:force_divisible_by=2,fps=24',
      '-pix_fmt',
      'yuv420p',
      '-c:v',
      'libx264',
      '-threads',
      '2',
      '-preset',
      'veryfast',
      '-c:a',
      'aac',
      '-movflags',
      '+faststart',
      video,
    ]);
    await unlink(input);
    const { stdout } = await run(
      'ffprobe',
      [
        '-v',
        'error',
        '-show_entries',
        'stream=codec_type,duration',
        '-of',
        'json',
        video,
      ],
      { timeout: 10000 },
    );
    const streams = JSON.parse(stdout).streams as {
      codec_type: string;
      duration: string;
    }[];
    const duration = Number(
      streams.find((s) => s.codec_type === 'video')?.duration,
    );
    if (
      !Number.isFinite(duration) ||
      duration < limits.min - 0.25 ||
      duration > limits.max + limits.slack ||
      !streams.some(
        (s) => s.codec_type === 'audio' && Number(s.duration) >= duration - 1,
      )
    )
      throw new BadRequestException(limits.message);
    await convert(['-i', video, '-frames:v', '1', join(dir, 'portrait.jpg')]);
    return { id, metrics, duration };
  } catch (e) {
    await removeClip(id);
    if (e instanceof BadRequestException) throw e;
    if ((e as NodeJS.ErrnoException).code === 'ENOENT')
      throw new ServiceUnavailableException(
        'Máy chủ thiếu FFmpeg hoặc FFprobe.',
      );
    throw new BadRequestException(
      'Không đọc được video hoặc âm thanh. Vui lòng kiểm tra bản quay.',
    );
  }
}
