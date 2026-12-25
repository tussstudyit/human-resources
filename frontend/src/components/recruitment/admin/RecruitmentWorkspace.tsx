"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Video,
  ArrowUpRight,
  CalendarCheck,
  CircleAlert,
  Inbox,
  Mail,
  Clock3,
  FileSearch,
  ChartNoAxesCombined,
  Columns3,
  ListChecks,
} from "lucide-react";
import { useMinuteClock } from "@/hooks/useMinuteClock";
import { stage } from "./stage";
import { api } from "@/lib/api";
import type { Candidate, InterviewScheduleInfo } from "@/types/recruitment";

export const views = [
  ["board", "Bảng tuyển dụng", Columns3],
  ["score", "Chấm CV", FileSearch],
  ["calendar", "Lịch phỏng vấn", CalendarDays],
  ["mail", "Hộp thư HR", Mail],
  ["tests", "Bài trắc nghiệm", ListChecks],
  ["report", "Thống kê", ChartNoAxesCombined],
] as const;
export type View = (typeof views)[number][0];
type Props = {
  rows: Candidate[];
  titles: Record<string, string>;
  open: (c: Candidate, slot?: string) => void;
};
export function dayVN(value: string | number) {
  const d = new Date(value);
  return Number.isFinite(+d)
    ? new Date(+d + 7 * 3600000).toISOString().slice(0, 10)
    : "";
}
const dayMs = 86400000;
function shift(date: string, n: number) {
  return new Date(Date.parse(date) + n * dayMs).toISOString().slice(0, 10);
}
function label(date: string) {
  return date.split("-").reverse().join("/");
}
const vnTime = (time: string) =>
  new Date(time).toLocaleTimeString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
const parsed = (c: Candidate) =>
  Array.isArray(c.parsedSkillsJson) ? null : c.parsedSkillsJson;
const meeting = (c: Candidate) => parsed(c)?.interviewSchedule;
const ui =
  "rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:border-slate-400 disabled:opacity-50";
const status = (m: InterviewScheduleInfo) =>
  m.rsvpStatus === "CONFIRMED"
    ? "Đã xác nhận"
    : m.rsvpStatus === "RESCHEDULE_REQUESTED"
      ? "Xin đổi giờ"
      : "Chờ xác nhận";
function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-600">
      <Inbox className="mx-auto mb-2 text-slate-400" />
      {children}
    </div>
  );
}

export function InterviewCalendar({ rows, titles, open }: Props) {
  const now = useMinuteClock();
  const today = dayVN(now);
  const [date, setDate] = useState(today);
  const [mode, setMode] = useState<"Ngày" | "Tuần" | "Tháng">("Tuần");
  const [planning, setPlanning] = useState(false);
  const [candidateId, setCandidateId] = useState("");
  const [hour, setHour] = useState("");
  const eligible = rows.filter(
    (c) =>
      stage(c) === "evaluated" &&
      c.aiStatus === "DONE" &&
      parsed(c)?.evaluation?.approvalStatus === "APPROVED",
  );
  const target = eligible.find((c) => c.id === candidateId);
  const slot = date + "T" + hour;
  const future = Date.parse(slot + ":00+07:00") > now;
  const appointments = rows
    .flatMap((c) => {
      const m = meeting(c);
      if (
        !m?.time ||
        !dayVN(m.time) ||
        m.status === "CANCELLED" ||
        (!m.googleMeetUrl &&
          !["SCHEDULED", "COMPLETED"].includes(m.status || ""))
      )
        return [];
      return [{ c, m, time: m.time, day: dayVN(m.time) }];
    })
    .sort((a, b) => Date.parse(a.time) - Date.parse(b.time));
  const first = mode === "Tháng" ? date.slice(0, 7) + "-01" : date;
  const monday = shift(first, -((new Date(first).getUTCDay() + 6) % 7));
  const days = Array.from(
    { length: mode === "Tháng" ? 42 : mode === "Tuần" ? 7 : 1 },
    (_, i) => (mode === "Ngày" ? date : shift(monday, i)),
  );
  const visible = appointments.filter(
    (a) =>
      days.includes(a.day) &&
      (mode !== "Tháng" || a.day.slice(0, 7) === date.slice(0, 7)),
  );
  const jump = (n: number) => {
    if (mode === "Tháng") {
      const d = new Date(first);
      d.setUTCMonth(d.getUTCMonth() + n);
      setDate(d.toISOString().slice(0, 10));
    } else setDate(shift(date, n * (mode === "Ngày" ? 1 : 7)));
  };
  const upcoming = appointments.find((a) => Date.parse(a.time) + 3600000 > now);
  return (
    <section className="space-y-4" aria-label="Lịch phỏng vấn">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          className="uc-btn uc-primary"
          aria-expanded={planning}
          onClick={() => setPlanning(!planning)}
        >
          <CalendarDays size={17} />
          {planning ? "Đóng chọn lịch" : "Lên lịch phỏng vấn"}
        </button>
      </div>
      {planning && (
        <div className="uc-sheet p-4">
          {!eligible.length ? (
            <p>
              Chưa có hồ sơ đủ điều kiện trong bộ lọc. Hãy duyệt kết quả của ứng
              viên chưa có lịch trong bảng tuyển dụng.
            </p>
          ) : (
            <form
              className="flex flex-wrap items-end gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (target && future) {
                  open(target, slot);
                  setPlanning(false);
                  setCandidateId("");
                  setHour("");
                }
              }}
            >
              <label className="grid min-w-0 flex-1 basis-60 gap-1">
                Ứng viên đã duyệt
                <select
                  className={ui + " w-full min-w-0 truncate"}
                  required
                  value={target?.id || ""}
                  onChange={(e) => setCandidateId(e.target.value)}
                >
                  <option value="">Chọn hồ sơ</option>
                  {eligible.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} · {titles[c.jobId]} · {c.email}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1">
                Ngày phỏng vấn
                <input
                  type="date"
                  className={ui}
                  min={today}
                  max="9998-12-31"
                  value={date}
                  required
                  onChange={(e) => {
                    if (e.target.value && e.target.validity.valid)
                      setDate(e.target.value);
                  }}
                />
              </label>
              <label className="grid gap-1">
                Giờ Việt Nam
                <input
                  type="time"
                  className={ui}
                  required
                  value={hour}
                  onChange={(e) => setHour(e.target.value)}
                />
              </label>
              <button
                type="submit"
                className="uc-btn"
                disabled={!target || !future}
              >
                Xem lại lịch hẹn
              </button>
              <p className="uc-muted w-full">
                {hour && !future
                  ? "Chọn ngày và giờ trong tương lai."
                  : "Bạn sẽ kiểm tra hồ sơ và nhập email người phỏng vấn trước khi gửi thư mời."}
              </p>
            </form>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            {mode === "Tháng"
              ? "Tháng " + date.slice(5, 7) + "/" + date.slice(0, 4)
              : mode === "Tuần"
                ? label(days[0]) + " – " + label(days[6])
                : label(date)}
          </h2>
          <p className="text-xs text-slate-600">
            Giờ Việt Nam · {visible.length} cuộc hẹn từ hồ sơ tuyển dụng
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <button className={ui} aria-label="Kỳ trước" onClick={() => jump(-1)}>
            <ChevronLeft size={18} />
          </button>
          <button className={ui} onClick={() => setDate(today)}>
            Hôm nay
          </button>
          <button className={ui} aria-label="Kỳ sau" onClick={() => jump(1)}>
            <ChevronRight size={18} />
          </button>
          <input
            aria-label="Chọn ngày"
            className={ui + " max-w-full"}
            type="date"
            min="1900-01-01"
            max="9998-12-31"
            value={date}
            onChange={(e) => {
              if (e.target.value && e.target.validity.valid)
                setDate(e.target.value);
            }}
          />
          {(["Ngày", "Tuần", "Tháng"] as const).map((item) => (
            <button
              key={item}
              className={
                ui + " aria-pressed:bg-slate-900 aria-pressed:text-white"
              }
              aria-pressed={mode === item}
              onClick={() => setMode(item)}
            >
              {item}
            </button>
          ))}
        </div>
      </div>
      {mode !== "Ngày" && (
        <div className="grid grid-cols-7 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {["T2", "T3", "T4", "T5", "T6", "T7", "CN"].map((d) => (
            <div
              key={d}
              className="bg-slate-100 py-2 text-center text-xs font-medium text-slate-600"
            >
              {d}
            </div>
          ))}
          {days.map((d) => {
            const slots = appointments.filter((a) => a.day === d);
            return (
              <button
                key={d}
                onClick={() => {
                  setDate(d);
                  setMode("Ngày");
                }}
                aria-label={label(d) + ", " + slots.length + " cuộc hẹn"}
                className={
                  "min-w-0 border-r border-t border-slate-100 p-1 text-center align-top hover:bg-rose-50 sm:p-2 sm:text-left " +
                  (d === date ? "bg-rose-50" : "") +
                  (mode === "Tháng" && d.slice(0, 7) !== date.slice(0, 7)
                    ? " text-slate-400"
                    : " text-slate-800")
                }
              >
                <span className="flex flex-wrap items-center justify-center gap-1 sm:justify-between">
                  <span
                    className={
                      "inline-grid size-7 place-items-center rounded-full text-sm " +
                      (d === today ? "bg-rose-700 text-white" : "")
                    }
                  >
                    {Number(d.slice(-2))}
                  </span>
                  {slots.length > 0 && (
                    <span className="rounded-full bg-blue-100 px-1.5 text-xs text-blue-900">
                      {slots.length}
                    </span>
                  )}
                </span>
                {mode === "Tuần" && (
                  <span className="hidden min-h-12 sm:block">
                    {slots.slice(0, 2).map((a) => (
                      <span
                        className="mt-1 block truncate rounded bg-blue-50 p-1 text-xs text-blue-900"
                        key={a.c.id}
                      >
                        {vnTime(a.time)} {a.c.name}
                      </span>
                    ))}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
      {visible.length === 0 && (
        <Empty>
          Chưa có lịch trong khoảng này.
          {upcoming && (
            <button
              className="ml-2 underline"
              onClick={() => setDate(upcoming.day)}
            >
              Xem lịch gần nhất · {label(upcoming.day)}
            </button>
          )}
        </Empty>
      )}
      {visible.map(({ c, m, day, time }) => (
        <article
          key={c.id}
          className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-200 bg-white p-4"
        >
          <div className="w-32">
            <p className="font-semibold tabular-nums text-slate-900">
              {vnTime(time)} –{" "}
              {vnTime(new Date(Date.parse(time) + 3600000).toISOString())}
            </p>
            <p className="text-xs text-slate-600">{label(day)}</p>
          </div>
          <div className="min-w-0 flex-1 basis-48 break-words">
            <button
              className="font-semibold text-slate-900 hover:underline"
              onClick={() => open(c)}
            >
              {c.name} <ArrowUpRight className="inline" size={14} />
            </button>
            <p className="text-sm text-slate-600">{titles[c.jobId]}</p>
            <p className="break-all text-xs text-slate-500">
              {m.type === "OFFLINE" || m.type === "OFFICE"
                ? "Tại văn phòng"
                : m.googleMeetUrl
                  ? "Google Meet"
                  : "Phỏng vấn"}{" "}
              ·{" "}
              {m.interviewer?.email ||
                m.interviewer?.name ||
                "Chưa có thông tin"}
            </p>
          </div>
          <span
            className={
              "rounded-lg px-2 py-1 text-xs font-medium " +
              (m.rsvpStatus === "CONFIRMED"
                ? "bg-emerald-50 text-emerald-800"
                : "bg-amber-50 text-amber-900")
            }
          >
            {m.status === "COMPLETED" || Date.parse(time) + 3600000 <= now
              ? "Đã kết thúc"
              : status(m)}
          </span>
          {m.status !== "COMPLETED" &&
            Date.parse(time) + 3600000 > now &&
            m.googleMeetUrl &&
            /^https:\/\/meet\.google\.com\/[a-z0-9-]+$/i.test(
              m.googleMeetUrl,
            ) && (
              <a
                className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-3 py-2 text-sm text-white"
                href={m.googleMeetUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Video size={16} />
                Vào Meet
              </a>
            )}
        </article>
      ))}
    </section>
  );
}

type Delivery = {
  id: string;
  candidateId: string;
  createdAt: string;
  kind: string;
  status: string;
};
const deliveryLabels: Record<string, string> = {
  SENT: "Máy chủ đã nhận thư",
  PENDING: "Chờ gửi",
  PROCESSING: "Đang xử lý",
  FAILED: "Thất bại",
  UNKNOWN: "Cần đối chiếu",
};
export function RecruitmentWorkspace({
  rows,
  titles,
  open,
  view,
}: Props & { view: View }) {
  const now = useMinuteClock(view === "report");
  const [mail, setMail] = useState<Delivery[] | null>(null);
  const [mailStatus, setMailStatus] = useState("");
  const [mailKind, setMailKind] = useState("");
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (view !== "mail") return;
    let active = true;
    const load = () =>
      api
        .get("/recruitment/deliveries")
        .then((res) => {
          if (active) {
            setMail(res.data);
            setError(false);
          }
        })
        .catch(() => {
          if (active) setError(true);
        });
    void load();
    const timer = setInterval(load, 15000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [view, revision]);
  const byId = useMemo(() => new Map(rows.map((c) => [c.id, c])), [rows]);
  if (view === "calendar")
    return <InterviewCalendar rows={rows} titles={titles} open={open} />;
  if (view === "mail") {
    const visible = mail
      ?.filter(
        (e) =>
          byId.has(e.candidateId) &&
          (!mailStatus || mailStatus === e.status) &&
          (!mailKind || mailKind === e.kind),
      )
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    return (
      <section className="space-y-3">
        <div className="flex flex-wrap justify-between gap-2">
          <h2 className="font-semibold">
            Lịch sử gửi thư · 200 lượt gần nhất toàn hệ thống
          </h2>
          <button className={ui} onClick={() => setRevision((v) => v + 1)}>
            Cập nhật thư
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            aria-label="Loại thư"
            className={ui}
            value={mailKind}
            onChange={(e) => setMailKind(e.target.value)}
          >
            <option value="">Tất cả loại thư</option>
            <option value="INTERVIEW">Mời phỏng vấn</option>
            <option value="REJECT">Từ chối</option>
            <option value="POOL">Kho nhân tài</option>
          </select>
          <select
            aria-label="Trạng thái gửi"
            className={ui}
            value={mailStatus}
            onChange={(e) => setMailStatus(e.target.value)}
          >
            <option value="">Tất cả trạng thái</option>
            {Object.entries(deliveryLabels).map(([key, text]) => (
              <option key={key} value={key}>
                {text}
              </option>
            ))}
          </select>
        </div>
        {error ? (
          <p role="alert">Không tải được lịch sử gửi. Hãy cập nhật lại.</p>
        ) : !visible ? (
          <p>Đang tải…</p>
        ) : !visible.length ? (
          <Empty>Chưa có thư phù hợp với bộ lọc.</Empty>
        ) : (
          visible.map((e) => {
            const c = byId.get(e.candidateId)!;
            return (
              <button
                key={e.id}
                onClick={() => open(c)}
                className="flex w-full flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 text-left text-sm hover:border-rose-400"
              >
                <div className="min-w-0 flex-1 basis-44 break-all">
                  <b>{c.name}</b>
                  <p className="text-slate-600">{c.email}</p>
                </div>
                <div className="flex-1 basis-36">
                  {e.kind === "INTERVIEW"
                    ? "Thư mời phỏng vấn"
                    : e.kind === "REJECT"
                      ? "Thư từ chối"
                      : "Kho nhân tài"}
                  <p className="text-xs text-slate-600">
                    {new Date(e.createdAt).toLocaleString("vi-VN", {
                      timeZone: "Asia/Ho_Chi_Minh",
                    })}
                  </p>
                </div>
                <span
                  className={
                    e.status === "SENT" ? "text-emerald-800" : "text-amber-900"
                  }
                >
                  {deliveryLabels[e.status] || "Chưa xác nhận"}
                </span>
                <ArrowUpRight size={16} />
              </button>
            );
          })
        )}
      </section>
    );
  }
  const scored = rows.filter((c) => c.matchScore != null);
  const waiting = rows.filter((c) => c.aiStatus === "PENDING").length;
  if (view === "report") {
    const groups = [
      ["Từ 80 điểm", scored.filter((c) => c.matchScore! >= 80).length],
      [
        "50 đến dưới 80",
        scored.filter((c) => c.matchScore! >= 50 && c.matchScore! < 80).length,
      ],
      ["Dưới 50 điểm", scored.filter((c) => c.matchScore! < 50).length],
      ["Chưa có điểm", rows.length - scored.length],
    ] as const;
    const today = dayVN(now);
    const counts = Array.from({ length: 7 }, (_, i) => shift(today, i - 6)).map(
      (d) =>
        [
          label(d).slice(0, 5),
          rows.filter((c) => dayVN(c.createdAt) === d).length,
        ] as const,
    );
    return (
      <div className="grid gap-4 md:grid-cols-2">
        {(
          [
            ["Phân bố điểm", groups],
            ["Hồ sơ nhận trong 7 ngày", counts],
          ] as const
        ).map(([title, items]) => (
          <section
            key={title}
            className="space-y-4 rounded-xl border bg-white p-5"
          >
            <h2 className="font-semibold">{title}</h2>
            {items.map(([label, num]) => (
              <div key={label} className="flex items-center gap-3 text-sm">
                <span className="w-28">{label}</span>
                <progress
                  className="h-2 flex-1 accent-rose-700"
                  max={Math.max(...items.map((x) => x[1]), 1)}
                  value={num}
                  aria-label={label}
                />
                <b>{num}</b>
              </div>
            ))}
          </section>
        ))}
        <p className="text-sm text-slate-700 md:col-span-2">
          Trong {rows.length} hồ sơ theo bộ lọc có {waiting} hồ sơ đang chấm,{" "}
          {rows.filter((c) => c.aiStatus === "FAILED").length} lỗi xử lý và{" "}
          {
            rows.filter(
              (c) =>
                dayVN(meeting(c)?.time || "") === today &&
                meeting(c)?.status === "SCHEDULED",
            ).length
          }{" "}
          lịch hôm nay.
        </p>
      </div>
    );
  }
  const rank = (c: Candidate) =>
    c.aiStatus === "PENDING" ? 0 : c.aiStatus === "FAILED" ? 1 : 2;
  return (
    <section className="space-y-3">
      <h2 className="font-semibold">Theo dõi chấm CV · {waiting} đang xử lý</h2>
      <p className="text-sm text-slate-600">
        Mở hồ sơ để xem từng bước xử lý và bằng chứng cho mỗi tiêu chí.
      </p>
      {!rows.length && <Empty>Không có hồ sơ phù hợp.</Empty>}
      {[...rows]
        .sort(
          (a, b) =>
            rank(a) - rank(b) ||
            Date.parse(b.createdAt) - Date.parse(a.createdAt),
        )
        .map((c) => {
          const Icon =
            c.aiStatus === "PENDING"
              ? Clock3
              : c.aiStatus === "FAILED"
                ? CircleAlert
                : CalendarCheck;
          return (
            <button
              className="flex w-full flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 text-left hover:border-rose-400"
              key={c.id}
              onClick={() => open(c)}
            >
              <Icon
                size={20}
                className={
                  rank(c) === 2 ? "text-emerald-700" : "text-amber-700"
                }
              />
              <div className="min-w-0 flex-1 basis-44">
                <div className="font-semibold">{c.name}</div>
                <p className="text-xs text-slate-600">
                  {titles[c.jobId]} ·{" "}
                  {new Date(c.createdAt).toLocaleString("vi-VN", {
                    timeZone: "Asia/Ho_Chi_Minh",
                  })}
                </p>
              </div>
              {!!c._count?.visionChecks && (
                <span className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-3 py-1 text-sm text-rose-800">
                  <Video size={14} aria-hidden />
                  Có video
                </span>
              )}
              <span className="rounded-lg bg-slate-100 px-3 py-1 text-sm">
                {c.aiStatus === "PENDING"
                  ? "Theo dõi tiến trình"
                  : c.aiStatus === "FAILED"
                    ? "Lỗi xử lý"
                    : parsed(c)?.evaluation?.status === "NEEDS_REVIEW" &&
                        parsed(c)?.evaluation?.approvalStatus !== "APPROVED"
                      ? "Cần HR xem xét"
                      : "Đã xử lý"}
              </span>
              <b className="text-sm">
                {c.matchScore == null ? "Chưa có điểm" : c.matchScore + "/100"}
              </b>
              <ArrowUpRight size={16} />
            </button>
          );
        })}
    </section>
  );
}
