import { isAxiosError } from 'axios';

export const field =
  'w-full rounded-lg border border-slate-300 bg-white p-2 text-slate-900';
export const primary =
  'rounded-lg bg-rose-700 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-800 disabled:opacity-50';
export const secondary =
  'rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50';
export const card =
  'space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-900';
export const levels = {
  EASY: 'Dễ',
  MEDIUM: 'Trung bình',
  HARD: 'Khó',
} as const;
export const LETTERS = 'ABCDEF';

/** The server's own message when it sent one. */
export function reason(error: unknown, fallback: string) {
  const message = isAxiosError(error) ? error.response?.data?.message : null;
  return typeof message === 'string'
    ? message
    : Array.isArray(message)
      ? message.join(' ')
      : fallback;
}
export const showTime = (iso: string) =>
  new Date(iso).toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    dateStyle: 'short',
    timeStyle: 'short',
  });
