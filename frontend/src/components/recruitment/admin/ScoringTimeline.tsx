"use client";

import { useEffect, useState } from "react";
import { Check, Clock3, LoaderCircle, CircleAlert } from "lucide-react";
import { API_URL } from "@/lib/api";
import type { Candidate, EvaluationHistory } from "@/types/recruitment";

const labels: Record<string, string> = {
  PDF: "Đọc văn bản PDF",
  JD: "Phân tích yêu cầu vị trí",
  EXTRACT: "Trích xuất kinh nghiệm và kỹ năng",
  REPAIR: "Kiểm tra lại dữ liệu AI",
  VERIFY: "Đối chiếu bằng chứng và tính điểm",
  FEEDBACK: "Tổng hợp nhận xét",
};
type Progress = {
  id: string | null;
  status: string;
  createdAt?: string;
  claimedAt?: string;
  finishedAt?: string;
  events: { createdAt: string; data: Record<string, unknown> }[];
};
const pending = (status: string) => ["PENDING", "PROCESSING"].includes(status);

export async function readProgress(
  stream: ReadableStream<Uint8Array>,
  onRecord: (value: Progress) => void,
) {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const frames = buffer.split(/\r?\n\r?\n/);
      buffer = frames.pop() || "";
      for (const frame of frames) {
        const payload = frame
          .split(/\r?\n/)
          .filter((x) => x.startsWith("data:"))
          .map((x) => x.slice(5))
          .join("\n");
        if (payload) onRecord(JSON.parse(payload));
      }
    }
  } finally {
    reader.releaseLock();
  }
}

export function ScoringTimeline({
  candidate,
  run, expanded=false,
}: {
  candidate: Candidate;
  run?: EvaluationHistory; expanded?: boolean;
}) {
  const [live, setLive] = useState<Progress & { candidateId: string }>();
  const [offline, setOffline] = useState(false);
  const [now, setNow] = useState(Date.now);
  const active = candidate.aiStatus === "PENDING";
  const parsed = candidate.parsedSkillsJson;
  const id =
    parsed && !Array.isArray(parsed) ? parsed.evaluation?.id : undefined;
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    let retry: ReturnType<typeof setTimeout>;
    let done = false;
    async function connect() {
      try {
        const res = await fetch(
          API_URL +
            "/recruitment/candidates/" +
            encodeURIComponent(candidate.id) +
            "/progress",
          {
            signal: controller.signal,
            headers: {
              Accept: "text/event-stream",
              Authorization: "Bearer " + localStorage.getItem("token"),
            },
            cache: "no-store",
          },
        );
        if (!res.ok || !res.body) throw Error();
        await readProgress(res.body, (value) => {
          if (controller.signal.aborted) return;
          setOffline(false);
          setLive({ ...value, candidateId: candidate.id });
          done = !pending(value.status);
        });
      } catch {
        /* Candidate polling remains active during a connection interruption. */
      }
      if (!done && !controller.signal.aborted) {
        setOffline(true);
        retry = setTimeout(connect, 8000);
      }
    }
    void connect();
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      controller.abort();
      clearTimeout(retry);
      clearInterval(tick);
    };
  }, [candidate.id, active, id]);
  const current =
    live?.candidateId === candidate.id && (!id || live.id === id)
      ? live
      : undefined;
  const record = active
    ? (current ??
      (run && pending(run.status) && (!id || run.id === id) ? run : undefined))
    : run;
  if (!active && !record) return null;
  const events =
    record?.events.filter((e) => labels[String(e.data.step)]) || [];
  const started = record?.createdAt || candidate.updatedAt;
  const working = active && (!record || pending(record.status));
  const end = record?.finishedAt || (!active ? candidate.updatedAt : null);
  const seconds = Math.max(
    0,
    Math.floor(((end ? Date.parse(end) : now) - Date.parse(started)) / 1000),
  );
  const items = [
    { name: "Tiếp nhận hồ sơ", time: started },
    ...(record?.claimedAt
      ? [{ name: "Hệ thống tiếp nhận xử lý", time: record.claimedAt }]
      : []),
    ...events.map((e) => ({
      name: labels[String(e.data.step)],
      time: e.createdAt,
    })),
  ];
  const failed = record?.status === "FAILED";
  const result = failed
    ? "Xử lý thất bại"
    : record?.status === "NEEDS_REVIEW"
      ? "Chuyển HR xem xét"
      : "Đã lưu kết quả";
  if (!working) items.push({ name: result, time: end || "" });
  const rows = (
    <ol className="mt-3 space-y-2">
      {items.map(({ name, time }, index) => {
        const last = index === items.length - 1;
        const Icon =
          last && working ? LoaderCircle : last && failed ? CircleAlert : Check;
        return (
          <li key={name} className="flex items-center gap-2 text-sm">
            <Icon
              aria-hidden
              size={16}
              className={
                last && working
                  ? "motion-safe:animate-spin text-blue-700"
                  : last && failed
                    ? "text-red-700"
                    : "text-emerald-700"
              }
            />
            <span>
              {last && working && items.length === 1
                ? "Đã nhận hồ sơ · Chờ thẩm định"
                : name}
            </span>
            <time className="ml-auto text-xs tabular-nums text-slate-600">
              {time &&
                new Date(time).toLocaleTimeString("vi-VN", {
                  timeZone: "Asia/Ho_Chi_Minh",
                  hour12: false,
                })}
            </time>
          </li>
        );
      })}
    </ol>
  );
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
      <div className="flex items-center gap-2 text-sm font-semibold">
        <Clock3 size={16} />
        Tiến trình chấm CV
        {Number.isFinite(seconds) && (
          <span className="ml-auto text-xs tabular-nums">
            {Math.floor(seconds / 60)} phút {seconds % 60} giây
          </span>
        )}
      </div>
      {working || expanded ? (
        <>
          <span role="status" className="sr-only">
            {items.at(-1)?.name}
          </span>
          {rows}
          <p className="mt-3 text-xs text-slate-600">
            {!working ? result : offline
              ? "Kết nối trực tiếp bị gián đoạn. Đang thử lại…"
              : "Hồ sơ tiếp tục được xử lý khi bạn đóng cửa sổ này."}
          </p>
        </>
      ) : (
        <details className="mt-2">
          <summary className="cursor-pointer text-sm">
            {result} · Xem các mốc đã ghi nhận
          </summary>
          {rows}
        </details>
      )}
    </div>
  );
}
