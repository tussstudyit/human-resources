'use client';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { CloudOff } from 'lucide-react';

export function JobsError() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <main className="grid min-h-screen place-items-center bg-slate-50 p-4 text-slate-900">
      <div className="max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <CloudOff className="mx-auto text-rose-700" size={36} />
        <h1 className="text-2xl font-bold">UpCareer</h1>
        <p role="alert">
          Không thể tải danh sách việc làm từ máy chủ. Vui lòng thử lại sau.
        </p>
        <button
          disabled={pending}
          onClick={() => startTransition(() => router.refresh())}
          className="cursor-pointer rounded-xl bg-rose-700 px-5 py-3 font-semibold text-white disabled:opacity-60"
        >
          {pending ? 'Đang tải…' : 'Thử lại'}
        </button>
      </div>
    </main>
  );
}
