import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { ReadableStream } from "node:stream/web";
import { readProgress } from "../ScoringTimeline";
import { InterviewCalendar, RecruitmentWorkspace, dayVN } from "../RecruitmentWorkspace";
import { extractContact } from "@/components/topdev/CvPreview";
import type { Candidate } from "@/types/recruitment";

describe("Recruitment workspace", () => {
  it("decodes split UTF-8 progress frames, comments and CRLF separators", async () => {
    const raw =
      ': heartbeat\n\nid: 1\r\ndata: {"id":"hồ sơ","status":"PROCESSING","events":[]}\r\n\r\ndata: {"id":"hồ sơ","status":"DONE","events":[]}\n\n';
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const byte of new TextEncoder().encode(raw))
          controller.enqueue(Uint8Array.of(byte));
        controller.close();
      },
    });
    const receive = vi.fn();
    await readProgress(
      stream as unknown as Parameters<typeof readProgress>[0],
      receive,
    );
    expect(receive.mock.calls.map(([x]) => [x.id, x.status])).toEqual([
      ["hồ sơ", "PROCESSING"],
      ["hồ sơ", "DONE"],
    ]);
  });

  it("groups interviews by the local day in Vietnam", () => {
    expect(dayVN("2026-12-31T16:59:59Z")).toBe("2026-12-31");
    expect(dayVN("2026-12-31T17:00:00Z")).toBe("2027-01-01");
    expect(dayVN("invalid")).toBe("");
  });

  it("navigates from month to day, hides cancelled slots and opens the right profile", () => {
    const clock = vi
      .spyOn(Date, "now")
      .mockReturnValue(Date.parse("2026-07-11T02:00:00Z"));
    const open = vi.fn();
    const time = dayVN(Date.now()) + "T10:00:00+07:00";
    const slot = (name: string, status: string, url: string) =>
      ({
        id: name,
        name,
        jobId: "job",
        parsedSkillsJson: {
          interviewSchedule: {
            time,
            status,
            googleMeetUrl: url,
            rsvpStatus: "RESCHEDULE_REQUESTED",
          },
        },
      }) as Candidate;
    const row = slot(
      "Test CV",
      "SCHEDULED",
      "https://meet.google.com/abc-defg-hij",
    );
    render(
      <InterviewCalendar
        rows={[
          row,
          slot("Removed", "CANCELLED", "https://meet.google.com/removed"),
          slot(
            "Invalid",
            "SCHEDULED",
            "https://meet.google.com.example.invalid/test",
          ),
        ]}
        open={open}
        titles={{ job: "Test job" }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Tháng" }));
    fireEvent.click(screen.getByRole("button", { name: /, 2 cuộc hẹn/ }));
    expect(screen.getAllByText("10:00 – 11:00")).toHaveLength(2);
    expect(screen.queryByText("Removed")).toBeNull();
    expect(screen.getByRole("link", { name: "Vào Meet" })).toHaveAttribute(
      "href",
      "https://meet.google.com/abc-defg-hij",
    );
    fireEvent.click(screen.getByRole("button", { name: "Test CV" }));
    expect(open).toHaveBeenCalledWith(row);
    fireEvent.click(screen.getByRole("button", { name: "Kỳ sau" }));
    expect(screen.queryByText("Test CV")).toBeNull();
    clock.mockRestore();
  });

  it("extracts Vietnamese contact fields without treating a job title as the name", () => {
    expect(
      extractContact(
        "Backend Engineer\nHọ và tên: Nguyễn An\nEmail: an+cv@example.invalid\n+84 901 234 567",
      ),
    ).toEqual({
      name: "Nguyễn An",
      email: "an+cv@example.invalid",
      phone: "+84901234567",
    });
    expect(extractContact("Software Engineer").name).toBeUndefined();
  });
});

it("passes only a reviewed, unscheduled application and the chosen local time to confirmation", () => {
  const open = vi.fn();
  const rows = ["APPROVED", "PENDING", "APPROVED"].map(
    (approvalStatus, i) =>
      ({
        id: String(i),
        name: "Person " + i,
        jobId: "role",
        aiStatus: "DONE",
        parsedSkillsJson: {
          evaluation: { approvalStatus },
          interviewSchedule: i === 2 ? { status: "SCHEDULED" } : undefined,
        },
      }) as Candidate,
  );
  render(
    <InterviewCalendar rows={rows} titles={{ role: "Dev" }} open={open} />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Lên lịch phỏng vấn" }));
  expect(screen.getAllByRole("option")).toHaveLength(2);
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "0" } });
  fireEvent.change(screen.getByLabelText("Ngày phỏng vấn"), {
    target: { value: "2099-11-01" },
  });
  fireEvent.change(screen.getByLabelText("Giờ Việt Nam"), {
    target: { value: "09:30" },
  });
  expect(open).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Xem lại lịch hẹn" }));
  expect(open).toHaveBeenCalledWith(rows[0], "2099-11-01T09:30");
});

it("marks only the profiles that have an interview video", () => {
  const row = (id: string, visionChecks: number) =>
    ({
      id,
      name: id,
      email: id + "@example.invalid",
      jobId: "job",
      aiStatus: "DONE",
      createdAt: "2026-07-11T02:00:00Z",
      _count: { visionChecks },
    }) as unknown as Candidate;
  render(
    <RecruitmentWorkspace
      view="score"
      rows={[row("An", 1), row("Bình", 0)]}
      titles={{ job: "Backend" }}
      open={vi.fn()}
    />,
  );
  expect(screen.getAllByText("Có video")).toHaveLength(1);
  expect(screen.getByText("Có video").closest("button")).toHaveTextContent("An");
});
