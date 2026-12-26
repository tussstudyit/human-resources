"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { CalendarDays, RefreshCw, Video, CheckCircle2 } from "lucide-react";
import { useMinuteClock } from "@/hooks/useMinuteClock";
import { API_URL } from "@/lib/api";
import TestInvitation from "@/components/assessment/candidate/TestInvitation";
import Link from "next/link";

const stages = {
  RECEIVED: "Đã tiếp nhận hồ sơ",
  REVIEW: "Đang xem xét hồ sơ",
  INTERVIEW: "Đã lên lịch phỏng vấn",
  REJECTED: "Đã kết thúc ứng tuyển",
  POOL: "Đã lưu vào kho nhân tài",
};
type RecordData = {
  title: string;
  createdAt: string;
  status: keyof typeof stages;
  testNotTaken?: boolean;
  interview: null | {
    time: string;
    meetUrl?: string;
    rsvpStatus?: string;
    rsvpToken?: string;
  };
};
function subscribeHash(refresh: () => void) {
  window.addEventListener("hashchange", refresh);
  return () => window.removeEventListener("hashchange", refresh);
}
export default function ApplicationTracking() {
  const hash = useSyncExternalStore(
    subscribeHash,
    () => window.location.hash,
    () => null,
  );
  const [revision, setRevision] = useState(0);
  return (
    <TrackingDetails
      key={JSON.stringify([hash, revision])}
      hash={hash}
      refresh={() => setRevision((n) => n + 1)}
    />
  );
}
function TrackingDetails({
  hash,
  refresh,
}: {
  hash: string | null;
  refresh: () => void;
}) {
  const [id, token] = (hash || "").slice(1).split("/");
  const valid = !!token && /^[0-9a-f-]{36}$/i.test(id);
  const [data, setData] = useState<RecordData>();
  const [error, setError] = useState(
    hash !== null && !valid
      ? "Vui lòng mở liên kết riêng đã nhận sau khi nộp CV."
      : "",
  );
  const now = useMinuteClock(!!data?.interview);
  useEffect(() => {
    if (!valid) return;
    const controller = new AbortController();
    fetch(API_URL + "/recruitment/applications/" + id + "/status", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (res) => {
        if (!res.ok)
          throw new Error(
            [401, 404].includes(res.status)
              ? "Liên kết đã hết hạn hoặc không còn hợp lệ. Vui lòng liên hệ bộ phận tuyển dụng."
              : "Chưa thể tải trạng thái. Vui lòng thử lại.",
          );
        const next = await res.json();
        if (!controller.signal.aborted) setData(next);
      })
      .catch((e) => {
        if (!controller.signal.aborted)
          setError(
            e instanceof TypeError ? "Không kết nối được máy chủ." : e.message,
          );
      });
    return () => controller.abort();
  }, [id, token, valid]);
  const m = data?.interview;
  const step =
    data?.status === "RECEIVED" ? 0 : data?.status === "REVIEW" ? 1 : 2;
  const live = m && Date.parse(m.time) + 3600000 > now;
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-12 text-slate-900">
      <div className="mx-auto max-w-xl space-y-6">
        <Link className="text-xl font-black tracking-tight" href="/careers">
          <span className="text-rose-700">UP</span>CAREER
        </Link>
        <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h1 className="text-2xl font-bold">Hồ sơ ứng tuyển</h1>
          {error ? (
            <p role="alert" className="text-rose-700">
              {error}
            </p>
          ) : !data ? (
            <p role="status">Đang tải…</p>
          ) : (
            <>
              <div>
                <h2 className="text-lg font-semibold">{data.title}</h2>
                <p className="text-sm text-slate-600">
                  APP-{id.slice(0, 8).toUpperCase()} · Nộp ngày{" "}
                  {new Date(data.createdAt).toLocaleDateString("vi-VN", {
                    timeZone: "Asia/Ho_Chi_Minh",
                  })}
                </p>
              </div>
              <ol
                aria-label="Các giai đoạn ứng tuyển"
                className="flex text-center text-xs font-medium"
              >
                {[
                  "Tiếp nhận",
                  "Xem xét",
                  data.status === "INTERVIEW" ? "Phỏng vấn" : "Phản hồi",
                ].map((label, i) => (
                  <li
                    key={label}
                    aria-current={step === i ? "step" : undefined}
                    className="relative flex flex-1 flex-col items-center gap-2"
                  >
                    {i > 0 && (
                      <span
                        aria-hidden
                        className={
                          "absolute right-1/2 top-4 h-0.5 w-full " +
                          (i <= step ? "bg-indigo-600" : "bg-slate-200")
                        }
                      />
                    )}
                    <span
                      aria-hidden
                      className={
                        "relative z-10 grid size-8 place-items-center rounded-full ring-4 ring-white " +
                        (i <= step
                          ? "bg-indigo-700 text-white"
                          : "bg-slate-100 text-slate-600")
                      }
                    >
                      {i < step ? <CheckCircle2 size={17} /> : i + 1}
                    </span>
                    {label}
                  </li>
                ))}
              </ol>
              <div
                role="status"
                className="rounded-xl bg-slate-50 p-4 text-sm text-slate-700"
              >
                <p className="font-semibold text-slate-900">
                  {stages[data.status]}
                </p>
                {step < 2 && (
                  <p className="mt-1">
                    Giữ riêng liên kết này để kiểm tra phản hồi từ bộ phận tuyển
                    dụng.
                  </p>
                )}
                {data.testNotTaken && (
                  <p className="mt-1">
                    Đã hết hạn làm bài thi trắc nghiệm mà chúng tôi chưa nhận
                    được bài làm, nên hồ sơ này đã đóng. Nếu bạn gặp sự cố kỹ
                    thuật, hãy trả lời thư mời thi để được hỗ trợ.
                  </p>
                )}
                {data.status === "REJECTED" && (
                  <Link
                    className="mt-2 inline-block text-indigo-700 underline"
                    href="/careers"
                  >
                    Tìm vị trí khác
                  </Link>
                )}
              </div>
              {m && (
                <div className="space-y-4 rounded-xl border border-slate-200 p-4">
                  <h3 className="font-semibold">
                    <CalendarDays className="mr-2 inline" size={18} />
                    {new Date(m.time).toLocaleString("vi-VN", {
                      dateStyle: "long",
                      timeStyle: "short",
                      timeZone: "Asia/Ho_Chi_Minh",
                    })}{" "}
                    · Giờ Việt Nam
                  </h3>
                  <p>
                    {!live
                      ? "Đã qua giờ phỏng vấn"
                      : m.rsvpStatus === "CONFIRMED"
                        ? "Bạn đã xác nhận tham gia"
                        : m.rsvpStatus === "RESCHEDULE_REQUESTED"
                          ? "Đã gửi yêu cầu đổi giờ"
                          : "Đang chờ bạn xác nhận"}
                  </p>
                  {live && m.meetUrl && (
                    <a
                      className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-white"
                      href={m.meetUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <Video size={16} />
                      Vào Google Meet
                    </a>
                  )}
                  {live && m.rsvpToken && (
                    <form
                      method="post"
                      action={
                        API_URL + "/recruitment/candidates/" + id + "/rsvp"
                      }
                      className="flex flex-wrap gap-3"
                    >
                      <input type="hidden" name="token" value={m.rsvpToken} />
                      <button
                        className="rounded-lg bg-slate-900 px-3 py-2 text-sm text-white"
                        name="status"
                        value="CONFIRMED"
                      >
                        Xác nhận tham gia
                      </button>
                      <button
                        className="rounded-lg border px-3 py-2 text-sm"
                        name="status"
                        value="RESCHEDULE"
                      >
                        Đề nghị đổi giờ
                      </button>
                    </form>
                  )}
                </div>
              )}
            </>
          )}
          <button
            onClick={refresh}
            className="inline-flex items-center gap-2 text-sm font-semibold text-rose-700"
          >
            <RefreshCw size={15} />
            Cập nhật trạng thái
          </button>
        </section>
        {data && !error && !["POOL", "REJECTED"].includes(data.status) && (
          <TestInvitation id={id} token={token} />
        )}
        <p className="text-sm text-slate-600">
          Chỉ bạn nên giữ liên kết này. Người có liên kết có thể xem hồ sơ và
          phản hồi lịch phỏng vấn hoặc làm bài thi.
        </p>
      </div>
    </main>
  );
}
