import { API_URL } from '@/lib/api';

export class TestError extends Error {
  constructor(
    message: string,
    /** 0 when the server could not be reached. */
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
  }
  /** Worth sending again without the candidate doing anything. */
  get temporary() {
    return this.status === 0 || this.status === 429 || this.status >= 500;
  }
}
export type TestCall = <T>(
  method: 'GET' | 'POST' | 'PUT',
  path?: string,
  body?: object,
  session?: string,
) => Promise<T>;

export const testApi =
  (id: string, token: string): TestCall =>
  async (method, path = '', body, session) => {
    let res: Response;
    const form = body instanceof FormData;
    try {
      res = await fetch(`${API_URL}/assessment/candidates/${id}/test${path}`, {
        method,
        cache: 'no-store',
        signal: AbortSignal.timeout(15000),
        headers: {
          'X-Tracking-Token': token,
          ...(session && { 'X-Test-Session': session }),
          ...(body && !form && { 'Content-Type': 'application/json' }),
        },
        body: form ? body : body && JSON.stringify(body),
      });
    } catch {
      throw new TestError('Mất kết nối máy chủ. Hãy kiểm tra mạng.', 0);
    }
    const data = await res.json().catch(() => null);
    if (!res.ok)
      throw new TestError(
        res.status === 401
          ? 'Liên kết đã hết hạn hoặc không hợp lệ. Hãy liên hệ bộ phận tuyển dụng.'
          : typeof data?.message === 'string'
            ? data.message
            : 'Máy chủ chưa xử lý được. Hãy thử lại.',
        res.status,
        data?.code,
      );
    return data;
  };
export const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : 'Có lỗi xảy ra. Hãy thử lại.';
/** The private link carries the application id and its token after the #. */
export function readLink(hash: string | null) {
  const [id = '', token = ''] = (hash ?? '').slice(1).split('/');
  return { id, token, valid: !!token && /^[0-9a-f-]{36}$/i.test(id) };
}
