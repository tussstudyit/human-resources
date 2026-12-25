'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import type { ImportReport } from '@/types/assessment';
import { LETTERS, primary, reason } from './shared';

export default function ImportPanel({ changed }: { changed: () => void }) {
  const [file, setFile] = useState<File>();
  const [report, setReport] = useState<ImportReport>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function send(chosen: File, save: boolean) {
    setBusy(true);
    setError('');
    try {
      const body = new FormData();
      body.append('file', chosen);
      body.append('save', String(save));
      const { data } = await api.post<ImportReport>(
        '/assessment/questions/import',
        body,
        { headers: { 'Content-Type': 'multipart/form-data' } },
      );
      setReport(data);
      if (save) {
        setFile(undefined);
        changed();
      }
    } catch (e) {
      setReport(undefined);
      setError(reason(e, 'Không đọc được tệp. Hãy thử lại.'));
    } finally {
      setBusy(false);
    }
  }
  const good = report?.rows.filter((r) => r.error === undefined).length ?? 0;
  const bad = report?.rows.filter((r) => r.error !== undefined) ?? [];
  return (
    <div className="space-y-3">
      <p>
        Nhập từ Excel (.xlsx) hoặc CSV, tối đa 500 câu.{' '}
        <a
          className="font-semibold text-rose-700 underline"
          href="/mau-cau-hoi-trac-nghiem.xlsx"
          download
        >
          Tải tệp mẫu
        </a>
      </p>
      <input
        type="file"
        aria-label="Tệp câu hỏi"
        accept=".xlsx,.csv"
        disabled={busy}
        onChange={(e) => {
          const chosen = e.target.files?.[0];
          setFile(chosen);
          setReport(undefined);
          setError('');
          if (chosen) void send(chosen, false);
        }}
      />
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      {report && !file && (
        <p role="status" className="text-emerald-800">
          Đã thêm {report.saved} câu ở trạng thái nháp. Hãy kiểm tra và duyệt.
        </p>
      )}
      {report && file && (
        <>
          <p role="status">
            Đọc được {good} câu hợp lệ, {bad.length} dòng cần sửa.
          </p>
          {bad.length > 0 && (
            <ul className="max-h-48 list-disc space-y-1 overflow-y-auto pl-5 text-red-800">
              {bad.map((r) => (
                <li key={r.row}>
                  Dòng {r.row}: {r.error}
                </li>
              ))}
            </ul>
          )}
          {good > 0 && (
            <>
              <ol className="max-h-64 space-y-2 overflow-y-auto rounded-lg border border-slate-200 p-3">
                {report.rows.map(
                  (r) =>
                    r.error === undefined && (
                      <li key={r.row}>
                        <b>Dòng {r.row}.</b>{' '}
                        <span className="whitespace-pre-wrap">
                          {r.question.text}
                        </span>
                        <span className="block text-slate-600">
                          Đáp án {LETTERS[r.question.correct]}:{' '}
                          {r.question.options[r.question.correct]} ·{' '}
                          {r.question.skill}
                        </span>
                      </li>
                    ),
                )}
              </ol>
              <button
                className={primary}
                disabled={busy}
                onClick={() => void send(file, true)}
              >
                {busy ? 'Đang nhập…' : `Nhập ${good} câu hợp lệ`}
              </button>
            </>
          )}
        </>
      )}
    </div>
  );
}
