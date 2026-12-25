import { access, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { RecruitmentService } from './recruitment.service.js';

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'upcareer-delete-'));
  vi.spyOn(process, 'cwd').mockReturnValue(root);
});
afterEach(async () => {
  vi.restoreAllMocks();
  await rm(root, { recursive: true, force: true });
});

it('removes test photos and old videos of that candidate only', async () => {
  const file = async (...parts: string[]) => {
    const folder = join(root, 'uploads', ...parts);
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, 'x'), 'x');
    return folder;
  };
  const mine = '11111111-1111-4111-8111-111111111111';
  const other = '22222222-2222-4222-8222-222222222222';
  const gone = [await file('tests', mine), await file('interviews', mine)];
  const kept = [await file('tests', other), await file('interviews', other)];
  const remove = vi.fn();
  const tx = {
    $queryRaw: vi.fn(),
    candidate: {
      findUnique: async () => ({
        cvUrl: 'shared.pdf',
        aiStatus: 'DONE',
        evaluations: [],
      }),
      count: async () => 1,
      delete: remove,
    },
    candidateVisionCheck: { findMany: async () => [{ id: mine }] },
    testAttempt: { findMany: async () => [{ id: mine }] },
  };
  const service = new RecruitmentService(
    { $transaction: (work: any) => work(tx) } as never,
    {} as never,
  );
  expect(await service.deleteCandidate('alice')).toMatchObject({
    fileCleanupPending: false,
  });
  expect(remove).toHaveBeenCalledOnce();
  for (const path of gone) await expect(access(path)).rejects.toThrow();
  for (const path of kept) await access(path);
});
