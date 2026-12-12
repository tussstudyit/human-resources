import { render, screen, fireEvent } from "@testing-library/react";
import { it, expect, vi } from "vitest";
import type { Candidate } from "@/types/recruitment";
import CandidateList from "../CandidateList";
import { stage } from "../stage";

const rows = ["Minh An", "Hải Anh"].map(
  (name, i) =>
    ({
      id: String(i),
      name,
      email: "dev" + i + "@example.invalid",
      jobId: "role",
      aiStatus: "DONE",
      matchScore: i ? 0 : 82,
      parsedSkillsJson: {
        evaluation: {
          status: "NEEDS_REVIEW",
          approvalStatus: i ? "PENDING" : "APPROVED",
          criteria: [
            {
              id: "skills",
              weight: 40,
              points: i ? 0 : 38,
              evidence: [{ quote: "Sample evidence " + i, segmentId: "A" }],
            },
          ],
        },
      },
    }) as unknown as Candidate,
);
it("shows the selected evidence and opens the same application after filtering", () => {
  const open = vi.fn();
  const list = (candidates: Candidate[]) => (
    <CandidateList
      candidates={candidates}
      jobTitles={{ role: "Dev" }}
      onSelectCandidate={open}
    />
  );
  const { rerender } = render(list(rows));
  fireEvent.click(screen.getByText("Kỹ năng phù hợp JD"));
  expect(screen.getByText(/Sample evidence 0/)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: /Hải Anh/ }));
  expect(screen.queryByText(/Sample evidence 0/)).not.toBeInTheDocument();
  expect(screen.getByText("0")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: /Mở hồ sơ đầy đủ/ }));
  expect(open).toHaveBeenLastCalledWith(rows[1]);
  rerender(list([rows[0]]));
  fireEvent.click(screen.getByRole("button", { name: /Mở hồ sơ đầy đủ/ }));
  expect(open).toHaveBeenLastCalledWith(rows[0]);
});
it("resolves reviewed and scheduled stages without losing HR decisions", () => {
  expect(stage(rows[0])).toBe("evaluated");
  expect(stage(rows[1])).toBe("review");
  expect(
    stage({
      ...rows[1],
      parsedSkillsJson: {
        ...rows[1].parsedSkillsJson,
        interviewSchedule: { status: "SCHEDULED" },
      },
    } as Candidate),
  ).toBe("interview");
});
