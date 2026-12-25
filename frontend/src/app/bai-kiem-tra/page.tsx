'use client';
import { useSyncExternalStore } from 'react';
import { readLink } from '@/components/assessment/candidate/testApi';
import TestRoom from '@/components/assessment/candidate/TestRoom';

function subscribe(refresh: () => void) {
  window.addEventListener('hashchange', refresh);
  return () => window.removeEventListener('hashchange', refresh);
}
export default function TestPage() {
  const hash = useSyncExternalStore(
    subscribe,
    () => window.location.hash,
    () => null,
  );
  const { id, token, valid } = readLink(hash);
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900">
      <div className="mx-auto max-w-3xl">
        {valid ? (
          <TestRoom key={hash} id={id} token={token} />
        ) : (
          hash !== null && (
            <p role="alert">
              Vui lòng mở bài thi từ liên kết theo dõi hồ sơ của bạn.
            </p>
          )
        )}
      </div>
    </main>
  );
}
