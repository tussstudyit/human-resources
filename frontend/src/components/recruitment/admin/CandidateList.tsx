"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  CalendarDays,
  FileSearch,
  Inbox,
  Mail,
  Phone,
  RotateCw,
  Video,
} from "lucide-react";
import type { Candidate, EvaluationHistory } from "@/types/recruitment";
import {
  getEvaluationHistory,
  fetchCandidateCvBlob,
  reEvaluateCandidate,
} from "@/lib/api/recruitment";
import { useToastStore } from "@/store/useToastStore";
import { ScoringTimeline } from "./ScoringTimeline";
import { labels, reasons } from "./assessmentCopy";
import { profile, stage, stageLabel } from "./stage";

type ListProps = {
  candidates: Candidate[];
  jobTitles: Record<string, string>;
  onSelectCandidate: (row: Candidate) => void;
  onCandidateUpdated?: (updated: Candidate) => void;
};
function Avatar({ row }: { row: Candidate }) {
  const name = (row.name || "").trim().split(/\s+/);
  const initials = name
    .slice(-2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
  return (
    <span
      aria-hidden
      className="uc-avatar"
      data-color={
        ["blue", "purple", "green", "amber"][row.id.charCodeAt(0) % 4]
      }
    >
      {initials || "CV"}
    </span>
  );
}

function OriginalCV({ id }: { id: string }) {
  const [url, setUrl] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true,
      source = "";
    fetchCandidateCvBlob(id)
      .then((blob) => {
        if (active) {
          source = URL.createObjectURL(blob);
          setUrl(source);
        }
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
      if (source) URL.revokeObjectURL(source);
    };
  }, [id]);
  if (failed)
    return (
      <p role="alert">Không tải được CV. Hãy kiểm tra kết nối và thử lại.</p>
    );
  return url ? (
    <>
      <iframe
        className="h-[55vh] w-full rounded-lg border border-slate-200"
        title="Bản gốc CV"
        src={url}
      />
      <a className="uc-btn" target="_blank" rel="noreferrer" href={url}>
        Mở PDF trong thẻ mới <ArrowUpRight size={16} />
      </a>
    </>
  ) : (
    <p role="status">Đang mở CV…</p>
  );
}
function Timeline({ row }: { row: Candidate }) {
  const [latest, setLatest] = useState<EvaluationHistory>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;

    getEvaluationHistory(row.id)
      .then((runs) => {
        if (active) {
          setError(false);
          setLatest(runs[0]);
        }
      })
      .catch(() => {
        if (active) {
          setError(true);
          setLatest(undefined);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [row.id, row.updatedAt, row.aiStatus]);
  return (
    <>
      {row.aiStatus !== "PENDING" && !latest && (
        <p role="status">
          {loading
            ? "Đang tải tiến trình…"
            : error
              ? "Không tải được tiến trình."
              : "Chưa có lịch sử chấm cho hồ sơ này."}
        </p>
      )}
      <ScoringTimeline candidate={row} run={latest} expanded />
    </>
  );
}
function Report({ row }: { row: Candidate }) {
  const data = profile(row),
    evaluation = data?.evaluation,
    slot = data?.interviewSchedule;
  const review = evaluation?.reviewReasons?.map(
    (code) => reasons[code] || "Cần kiểm tra lại thông tin hồ sơ.",
  );
  const scheduled = stage(row) === "interview" && slot;
  const skills = Array.isArray(row.parsedSkillsJson)
    ? row.parsedSkillsJson
    : data?.skills;
  return (
    <>
      {scheduled && (
        <div className="uc-note">
          <strong className="flex items-center gap-2">
            <CalendarDays size={16} />{" "}
            {slot.rsvpStatus === "RESCHEDULE_REQUESTED"
              ? "Ứng viên xin đổi giờ"
              : slot.rsvpStatus === "CONFIRMED"
                ? "Đã xác nhận lịch"
                : "Đã lên lịch phỏng vấn"}
          </strong>
          {slot.time && (
            <p>
              {new Date(slot.time).toLocaleString("vi-VN", {
                timeZone: "Asia/Ho_Chi_Minh",
                dateStyle: "long",
                timeStyle: "short",
              })}{" "}
              · UTC+7
            </p>
          )}
          {slot.googleMeetUrl &&
            /^https:\/\/meet\.google\.com\/[a-z0-9-]+$/i.test(
              slot.googleMeetUrl,
            ) && (
              <a
                target="_blank"
                rel="noreferrer"
                href={slot.googleMeetUrl}
                className="uc-btn mt-2"
              >
                <Video size={15} />
                Vào Google Meet
              </a>
            )}
        </div>
      )}
      <div className="flex items-center justify-between gap-2">
        <h3>Điểm phù hợp</h3>
        <span className="uc-muted">
          {row.matchScore == null ? (
            "Chưa có điểm"
          ) : (
            <>
              <strong className="uc-number">{row.matchScore}</strong> / 100
            </>
          )}
        </span>
      </div>
      {evaluation?.criteria?.map((c) => (
        <details key={c.id} className="uc-criterion">
          <summary>
            <span className="flex items-center justify-between gap-2">
              <span>{labels[c.id] || c.id}</span>
              <strong>
                {c.points}/{c.weight}
              </strong>
            </span>
            <progress
              max={c.weight || 1}
              value={c.points}
              aria-label={labels[c.id] || c.id}
            />
          </summary>
          {c.evidence?.length ? (
            c.evidence.map((item, i) => (
              <blockquote className="uc-note mt-2" key={i}>
                “{item.quote}” · {item.segmentId}
              </blockquote>
            ))
          ) : (
            <p className="uc-muted mt-2">Chưa có trích dẫn cho tiêu chí này.</p>
          )}
        </details>
      ))}
      {!!skills?.length && (
        <div className="flex flex-wrap gap-1.5">
          {skills.slice(0, 8).map((s, i) => (
            <span key={i} className="uc-chip">
              {s}
            </span>
          ))}
        </div>
      )}
      <div className="uc-note">
        <strong>
          {row.aiStatus === "FAILED"
            ? "Chưa thể chấm hồ sơ"
            : evaluation?.approvalStatus === "APPROVED"
              ? "HR đã duyệt kết quả"
              : review?.length
                ? "Nội dung cần kiểm tra"
                : "Nhận xét hồ sơ"}
        </strong>
        {review?.length ? (
          review.map((r, i) => <p key={i}>{r}</p>)
        ) : (
          <p>
            {row.summary ||
              "Mở hồ sơ đầy đủ để xem bằng chứng và các thao tác tiếp theo."}
          </p>
        )}
      </div>
    </>
  );
}
function Detail({
  row,
  title,
  onOpen,
  onBack,
  onCandidateUpdated,
  compact,
}: {
  row: Candidate;
  title: string;
  onOpen: () => void;
  onBack: () => void;
  onCandidateUpdated?: (updated: Candidate) => void;
  compact: boolean;
}) {
  const { showToast } = useToastStore();
  const [rescoring, setRescoring] = useState(false);
  const [tab, setTab] = useState<"report" | "cv" | "history">(
    row.aiStatus === "PENDING" ? "history" : "report",
  );
  const back = useRef<HTMLButtonElement>(null);
  const data = profile(row);
  const closed = !!(data?.rejection?.status === "REJECTED" || data?.talentPool?.tier);

  async function handleRescore() {
    setRescoring(true);
    try {
      const result = await reEvaluateCandidate(row.id);
      showToast({
        type: "success",
        title: "Đã gửi yêu cầu chấm lại",
        message: result.message,
      });
      onCandidateUpdated?.({
        ...row,
        aiStatus: "PENDING",
        matchScore: null,
        parsedSkillsJson: {
          ...data,
          evaluation: {
            id: "",
            status: "PENDING",
            approvalStatus: "PENDING_HR",
          },
        },
      });
    } catch (err) {
      showToast({
        type: "error",
        title: "Chưa chấm lại được",
        message:
          err instanceof Error ? err.message : "Vui lòng thử lại sau.",
      });
    } finally {
      setRescoring(false);
    }
  }
  useEffect(() => {
    if (compact && back.current?.offsetWidth) {
      back.current.focus({ preventScroll: true });
      back.current.closest("article")?.scrollIntoView({ block: "start" });
    }
  }, [compact]);
  return (
    <article className="uc-sheet uc-detail" aria-label="Tóm tắt ứng viên">
      <button ref={back} className="uc-btn uc-back" onClick={onBack}>
        <ArrowLeft size={16} />
        Quay lại danh sách
      </button>
      <div className="flex gap-3 items-center">
        <Avatar row={row} />
        <div>
          <h2>{row.name}</h2>
          <p className="uc-muted">{title}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 uc-muted">
        <a
          className="inline-flex items-center gap-1.5 break-all"
          href={"mailto:" + row.email}
        >
          <Mail size={14} className="shrink-0" />
          {row.email}
        </a>
        {row.phone && (
          <span className="inline-flex items-center gap-1.5">
            <Phone size={14} />
            {row.phone}
          </span>
        )}
      </div>
      <div className="uc-tabs">
        {(
          [
            ["report", "Đánh giá"],
            ["cv", "CV gốc"],
            ["history", "Tiến trình"],
          ] as const
        ).map(([key, text]) => (
          <button
            key={key}
            aria-pressed={tab === key}
            onClick={() => setTab(key)}
          >
            {text}
          </button>
        ))}
      </div>
      {tab === "cv" ? (
        <OriginalCV id={row.id} />
      ) : tab === "history" ? (
        <Timeline row={row} />
      ) : row.aiStatus === "PENDING" ? (
        <p role="status">
          Đang chấm CV. Xem các bước đã chạy trong mục Tiến trình.
        </p>
      ) : (
        <Report row={row} />
      )}
      <div className="flex flex-wrap gap-2">
        <button className="uc-btn uc-primary flex-1" onClick={onOpen}>
          <FileSearch size={17} />
          Mở hồ sơ đầy đủ
          <ArrowUpRight size={16} />
        </button>
        {onCandidateUpdated && !closed && (
          <button
            className="uc-btn shrink-0"
            disabled={rescoring}
            title="Chạy lại AI chấm điểm CV này"
            onClick={() => void handleRescore()}
          >
            <RotateCw
              size={15}
              aria-hidden
              className={rescoring ? "animate-spin" : undefined}
            />
            {rescoring ? "Đang gửi…" : "Chấm lại CV"}
          </button>
        )}
      </div>
    </article>
  );
}

export default function CandidateList({
  candidates,
  jobTitles,
  onSelectCandidate,
  onCandidateUpdated,
}: ListProps) {
  const [chosen, setChosen] = useState("");
  const [compact, setCompact] = useState(false);
  const selected = candidates.find((c) => c.id === chosen) ?? candidates[0];
  const selectedRef = useRef<HTMLButtonElement>(null);
  if (!selected)
    return (
      <div className="uc-empty">
        <Inbox size={30} />
        Không có hồ sơ phù hợp.
      </div>
    );
  const detail = compact && selected.id === chosen;
  return (
    <div className="uc-split" data-detail={detail}>
      <section className="uc-sheet uc-list" aria-label="Danh sách ứng viên">
        <div className="uc-list-title">
          <h3>
            Ứng viên <span className="uc-muted">({candidates.length})</span>
          </h3>
          <span className="uc-muted">Trạng thái</span>
        </div>
        {candidates.map((row) => {
          const active = selected.id === row.id;
          const [label, color] = stageLabel(row);
          return (
            <button
              className="uc-person"
              key={row.id}
              aria-pressed={active}
              ref={active ? selectedRef : undefined}
              onClick={() => {
                setChosen(row.id);
                setCompact(true);
              }}
            >
              <Avatar row={row} />
              <span className="min-w-0">
                <strong className="block">{row.name}</strong>
                <span className="uc-muted">{jobTitles[row.jobId]}</span>
              </span>
              <span className="uc-status" data-color={color}>
                {label}
              </span>
            </button>
          );
        })}
      </section>
      <Detail
        key={selected.id}
        row={selected}
        title={jobTitles[selected.jobId]}
        compact={detail}
        onOpen={() => onSelectCandidate(selected)}
        onCandidateUpdated={onCandidateUpdated}
        onBack={() => {
          setCompact(false);
          requestAnimationFrame(() => selectedRef.current?.focus());
        }}
      />
    </div>
  );
}
