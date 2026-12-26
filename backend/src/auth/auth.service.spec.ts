import { afterEach, describe, expect, it, vi } from 'vitest';
import * as bcrypt from 'bcrypt';
import { AuthService } from './auth.service.js';

describe('Public registration role boundary & HR approval gate', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('creates public registrant as inactive EMPLOYEE pending HR approval without issuing JWT', async () => {
    vi.stubEnv('N8N_WELCOME_WEBHOOK_URL', '');
    const create = vi.fn(async ({ data }: any) => ({ id: 'synthetic', ...data, department: null }));
    const prisma = { user: { findUnique: vi.fn(async () => null), create } };
    const jwt = { signAsync: vi.fn(async () => 'synthetic-token') };
    const service = new AuthService(prisma as any, jwt as any);

    const result = await service.register({
      email: 'synthetic@example.invalid',
      password: 'synthetic-test-only',
      fullName: 'Synthetic',
      role: 'HR',
    });

    expect(create.mock.calls[0][0].data.role).toBe('EMPLOYEE');
    expect(create.mock.calls[0][0].data.isActive).toBe(false);
    expect(result.user.role).toBe('EMPLOYEE');
    expect(result.user.isActive).toBe(false);
    expect(result.user).not.toHaveProperty('password');
    expect(result.pendingApproval).toBe(true);
    expect(result.accessToken).toBeNull();
    expect(jwt.signAsync).not.toHaveBeenCalled();
  });

  it('blocks login until HR approves the account and allows HR approve/reject actions', async () => {
    const hashedPassword = await bcrypt.hash('pass123456', 4);
    const pendingUser = {
      id: 'u-pending',
      email: 'newemp@example.com',
      fullName: 'New Employee',
      password: hashedPassword,
      role: 'EMPLOYEE',
      isActive: false,
      department: null,
    };
    const prisma = {
      user: {
        findUnique: vi.fn(async () => pendingUser),
        update: vi.fn(async ({ data }: any) => ({ ...pendingUser, ...data })),
        delete: vi.fn(async () => pendingUser),
      },
    };
    const jwt = { signAsync: vi.fn(async () => 'live-token') };
    const service = new AuthService(prisma as any, jwt as any);

    await expect(
      service.login({ email: 'newemp@example.com', password: 'pass123456' }),
    ).rejects.toThrow(/chờ Bộ phận HR phê duyệt/i);

    const approved = await service.approveUser('u-pending', 'upcareercvresources@gmail.com');
    expect(approved.user.isActive).toBe(true);
    expect(typeof approved.emailNotified).toBe('boolean');

    const rejected = await service.rejectPendingUser('u-pending');
    expect(rejected.deleted).toBe(true);
    expect(prisma.user.delete).toHaveBeenCalledWith({ where: { id: 'u-pending' } });
  });

  it('allows HR to delete non-HR employee accounts but strictly forbids deleting HR accounts', async () => {
    const hrAccount = {
      id: 'u-hr',
      email: 'upcareercvresources@gmail.com',
      fullName: 'Quản Trị HR UpCareer',
      role: 'HR',
      isActive: true,
    };
    const empAccount = {
      id: 'u-emp',
      email: 'emp@example.com',
      fullName: 'Nhân Viên A',
      role: 'EMPLOYEE',
      isActive: true,
    };
    const prisma = {
      user: {
        findUnique: vi.fn(async ({ where }: any) =>
          where.id === 'u-hr' ? hrAccount : where.id === 'u-emp' ? empAccount : null,
        ),
        delete: vi.fn(async () => empAccount),
      },
    };
    const jwt = { signAsync: vi.fn() };
    const service = new AuthService(prisma as any, jwt as any);

    await expect(service.deleteUser('u-hr', 'u-other-hr')).rejects.toThrow(
      /Không được phép xóa tài khoản Quản trị HR/i,
    );
    expect(prisma.user.delete).not.toHaveBeenCalled();

    const deleted = await service.deleteUser('u-emp', 'u-hr');
    expect(deleted.deleted).toBe(true);
    expect(prisma.user.delete).toHaveBeenCalledWith({ where: { id: 'u-emp' } });
  });
});
