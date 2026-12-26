import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { api } from '@/lib/api';
import {
  approveEvaluation,
  archiveCandidateTalentPool,
  deleteCandidate,
  fetchCandidateCvBlob,
  getEvaluationHistory,
  reEvaluateCandidate,
  rejectCandidate,
  scheduleCandidateInterview,
} from '@/lib/api/recruitment';
import type { ExamResult } from '@/types/assessment';
import type { Candidate, EvaluationHistory } from '@/types/recruitment';
import CandidateDetailModal from '../CandidateDetailModal';

const { showToast, auth } = vi.hoisted(() => ({
  showToast: vi.fn(),
  auth: { role: 'HR' },
}));
vi.mock('@/store/useAuthStore', () => ({
  useAuthStore: (select: (s: unknown) => unknown) => select({ user: auth }),
}));
vi.mock('@/store/useToastStore', () => ({
  useToastStore: () => ({ showToast }),
}));
vi.mock('@/lib/api/recruitment', () => ({
  approveEvaluation: vi.fn(),
  fetchCandidateCvBlob: vi.fn(),
  deleteCandidate: vi.fn(),
  rejectCandidate: vi.fn(),
  getEvaluationHistory: vi.fn(),
  getJobCandidates: vi.fn(),
  reEvaluateCandidate: vi.fn(),
  scheduleCandidateInterview: vi.fn(),
  archiveCandidateTalentPool: vi.fn(),
}));
vi.mock('../EvaluationPanel', () => ({ default: () => null }));

const candidate = {
  id: 'test',
  name: 'TEST Candidate',
  email: 'test@example.invalid',
  aiStatus: 'DONE',
  jobId: 'job',
  cvUrl: 'test.pdf',
  createdAt: '2026-12-25T02:00:00.000Z',
  updatedAt: '2026-12-25T02:00:00.000Z',
  parsedSkillsJson: {},
} as Candidate;
const approved: Candidate = {
  ...candidate,
  matchScore: 90,
  parsedSkillsJson: {
    evaluation: { id: 'run', status: 'DONE', approvalStatus: 'APPROVED' },
  },
};
const exam = {
  candidateId: 'test',
  email: 'test@example.invalid',
  attemptId: 'a1',
  state: 'SUBMITTED',
  score: 2,
  questionCount: 5,
  needed: 3,
  passed: false,
  submittedAt: '2026-12-26T04:42:00.000Z',
  monitoring: {
    level: 'REVIEW',
    reasons: [{ level: 'REVIEW', text: 'Trả lời 3 câu quá nhanh.' }],
  },
  skillScores: [],
  supportAt: null,
  notice: null,
  decision: null,
  closed: null,
  interviewAt: null,
  mail: null,
  group: 'REVIEW',
  todo: 'REVIEW',
} as unknown as ExamResult;
let results: ExamResult[];
const step = async (name: string) => {
  const heading = await screen.findByRole('heading', { name });
  return within(heading.closest('aside')!);
};
const openMenu = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Thao tác khác' }));

beforeEach(() => {
  vi.clearAllMocks();
  auth.role = 'HR';
  results = [];
  vi.spyOn(api, 'get').mockImplementation(async () => ({ data: results }));
  vi.mocked(getEvaluationHistory).mockResolvedValue([]);
  vi.mocked(fetchCandidateCvBlob).mockReturnValue(new Promise(() => {}));
});

it('requires confirmation, then removes exactly the selected candidate', async () => {
  const onClose = vi.fn();
  const deleted = vi.fn();
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  vi.mocked(deleteCandidate).mockResolvedValue({
    success: true,
    id: 'test',
    fileCleanupPending: false,
  });
  render(
    <CandidateDetailModal
      candidate={candidate}
      onClose={onClose}
      onCandidateDeleted={deleted}
    />,
  );
  openMenu();
  fireEvent.click(screen.getByRole('button', { name: 'Xóa hồ sơ' }));
  expect(deleteCandidate).not.toHaveBeenCalled();
  confirm.mockReturnValue(true);
  fireEvent.click(screen.getByRole('button', { name: 'Xóa hồ sơ' }));
  await waitFor(() => expect(deleted).toHaveBeenCalledWith('test'));
  expect(deleteCandidate).toHaveBeenCalledExactlyOnceWith('test');
  expect(onClose).toHaveBeenCalled();
});

it('keeps the record on a conflict and shows the reason of the server', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  const deleted = vi.fn();
  vi.mocked(deleteCandidate).mockRejectedValue({
    isAxiosError: true,
    response: { data: { message: 'Đang xử lý workflow' } },
  });
  render(
    <CandidateDetailModal
      candidate={candidate}
      onClose={vi.fn()}
      onCandidateDeleted={deleted}
    />,
  );
  openMenu();
  fireEvent.click(screen.getByRole('button', { name: 'Xóa hồ sơ' }));
  await waitFor(() =>
    expect(showToast).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'error', message: 'Đang xử lý workflow' }),
    ),
  );
  expect(deleted).not.toHaveBeenCalled();
});

it('offers an employee no action and no test, and no deletion while scoring', async () => {
  auth.role = 'EMPLOYEE';
  const { unmount } = render(
    <CandidateDetailModal candidate={candidate} onClose={vi.fn()} />,
  );
  await step('Chỉ xem');
  openMenu();
  expect(screen.queryByRole('button', { name: 'Xóa hồ sơ' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Bài thi' })).toBeNull();
  expect(api.get).not.toHaveBeenCalled();
  unmount();
  auth.role = 'HR';
  render(
    <CandidateDetailModal
      candidate={{ ...candidate, aiStatus: 'PENDING' }}
      onClose={vi.fn()}
    />,
  );
  await step('Đang chấm CV');
  openMenu();
  expect(screen.getByRole('button', { name: 'Xóa hồ sơ' })).toBeDisabled();
});

it('asks for approval first, then schedules or turns down after a confirmation', async () => {
  vi.mocked(approveEvaluation).mockResolvedValue({ success: true });
  const scored: Candidate = {
    ...approved,
    parsedSkillsJson: {
      evaluation: {
        id: 'run',
        status: 'DONE',
        approvalStatus: 'PENDING_HR',
      },
    },
  };
  const { rerender } = render(
    <CandidateDetailModal candidate={scored} onClose={vi.fn()} />,
  );
  let next = await step('Duyệt kết quả CV');
  expect(next.queryByRole('button', { name: /Từ chối/ })).toBeNull();
  fireEvent.click(next.getByRole('button', { name: 'Duyệt kết quả CV' }));
  await waitFor(() => expect(approveEvaluation).toHaveBeenCalledWith('run'));

  rerender(<CandidateDetailModal candidate={approved} onClose={vi.fn()} />);
  next = await step('Hẹn phỏng vấn hoặc phản hồi');
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  const button = next.getByRole('button', { name: 'Từ chối và gửi thư' });
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
  expect(confirm).toHaveBeenCalledWith(
    expect.stringContaining('test@example.invalid'),
  );
  expect(rejectCandidate).not.toHaveBeenCalled();
  confirm.mockReturnValue(true);
  vi.mocked(rejectCandidate).mockResolvedValue({ success: true, message: '' });
  fireEvent.click(button);
  await waitFor(() => expect(rejectCandidate).toHaveBeenCalledWith('test'));
});

it('schedules in Vietnamese time and asks before a talent pool mail', async () => {
  vi.mocked(scheduleCandidateInterview).mockResolvedValue({
    success: true,
    message: 'accepted',
  });
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  render(<CandidateDetailModal candidate={approved} onClose={vi.fn()} />);
  const next = await step('Hẹn phỏng vấn hoặc phản hồi');
  openMenu();
  fireEvent.click(screen.getByRole('button', { name: /Lưu kho nhân tài/ }));
  expect(confirm).toHaveBeenCalledOnce();
  expect(archiveCandidateTalentPool).not.toHaveBeenCalled();
  fireEvent.change(next.getByLabelText(/Bắt đầu/), {
    target: { value: '2099-01-03T09:30' },
  });
  fireEvent.change(next.getByLabelText('Email người phỏng vấn'), {
    target: { value: 'hr@example.org' },
  });
  fireEvent.click(
    next.getByRole('button', { name: 'Kiểm tra lịch và gửi thư mời' }),
  );
  await waitFor(() =>
    expect(scheduleCandidateInterview).toHaveBeenCalledWith('test', 'ONLINE', {
      start: '2099-01-03T02:30:00.000Z',
      interviewer: 'hr@example.org',
    }),
  );
});

it('lets HR decide on a test although the CV could not be scored', async () => {
  results = [exam];
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValue({ data: { mail: { success: true, message: '' } } });
  render(<CandidateDetailModal candidate={candidate} onClose={vi.fn()} />);
  const next = await step('Xem cảnh báo rồi chốt kết quả');
  expect(screen.getByText('2/5')).toBeVisible();
  expect(screen.getByText('CV chưa có điểm.')).toBeVisible();
  expect(screen.getByText(/Trả lời 3 câu quá nhanh/)).toBeVisible();
  openMenu();
  expect(
    screen.getByRole('button', { name: /Lưu kho nhân tài/ }),
  ).toHaveTextContent('Cần xác nhận bài thi không đạt trước.');
  const name = 'Xác nhận không đạt và gửi thư';
  fireEvent.click(next.getByRole('button', { name }));
  expect(post).not.toHaveBeenCalled();
  expect(next.getByText(/không thu hồi được/)).toBeVisible();
  fireEvent.click(next.getByRole('button', { name }));
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith('/assessment/attempts/a1/decision', {
      reason: '',
      decision: 'NOT_PASSED',
      notify: true,
    }),
  );
});

it('invites someone who passed through the test, not the CV route', async () => {
  results = [
    {
      ...exam,
      score: 5,
      passed: true,
      monitoring: null,
      group: 'PASSED',
      todo: 'INTERVIEW',
    },
  ];
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValue({ data: { mail: { success: true, message: '' } } });
  render(
    <CandidateDetailModal
      candidate={approved}
      initialSlot="2099-01-03T09:30"
      onClose={vi.fn()}
    />,
  );
  const next = await step('Hẹn lịch phỏng vấn');
  fireEvent.change(next.getByLabelText('Email người phỏng vấn'), {
    target: { value: 'hr@example.org' },
  });
  fireEvent.click(next.getByRole('button', { name: 'Gửi lịch phỏng vấn' }));
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith('/assessment/attempts/a1/interview', {
      start: '2099-01-03T02:30:00.000Z',
      interviewer: 'hr@example.org',
      interviewType: 'ONLINE',
    }),
  );
  expect(scheduleCandidateInterview).not.toHaveBeenCalled();
});

it('offers no mail for a closed profile, an unclear mail or before a meeting', async () => {
  const none = () => {
    expect(screen.queryByRole('button', { name: /gửi thư$/ })).toBeNull();
    openMenu();
    expect(
      screen.getByRole('button', { name: /Lưu kho nhân tài/ }),
    ).toBeDisabled();
  };
  const data = approved.parsedSkillsJson as object;
  const show = (row: Candidate) =>
    render(<CandidateDetailModal candidate={row} onClose={vi.fn()} />);
  let view = show({
    ...approved,
    parsedSkillsJson: {
      ...data,
      rejection: { status: 'REJECTED', emailSent: true },
    },
  });
  await step('Đã từ chối ứng viên');
  none();
  view.unmount();

  vi.mocked(getEvaluationHistory).mockResolvedValue([
    {
      id: 'run',
      status: 'DONE',
      createdAt: '2026-12-26T00:00:00Z',
      events: [
        {
          id: 'e',
          type: 'DELIVERY_REQUESTED',
          createdAt: '2026-12-26T00:00:00Z',
          data: { action: 'INTERVIEW', status: 'UNKNOWN' },
        },
      ],
    } as EvaluationHistory,
  ]);
  view = show(approved);
  const next = await step('Kiểm tra thư đã gửi');
  expect(next.getByRole('status')).toHaveTextContent('chưa xác nhận');
  none();
  view.unmount();

  vi.mocked(getEvaluationHistory).mockResolvedValue([]);
  show({
    ...approved,
    parsedSkillsJson: {
      ...data,
      interviewSchedule: {
        status: 'SCHEDULED',
        time: '2099-01-03T02:30:00.000Z',
        googleMeetUrl: 'https://meet.google.com/abc',
      },
    },
  });
  const meeting = await step('Phỏng vấn lúc 09:30 3/1/99');
  expect(
    meeting.getByRole('link', { name: 'Vào Google Meet' }),
  ).toHaveAttribute('href', 'https://meet.google.com/abc');
  none();
});

it('goes through the list without closing', async () => {
  const other = { ...approved, id: 'other', name: 'Other Candidate' };
  const onSelect = vi.fn();
  render(
    <CandidateDetailModal
      candidate={candidate}
      queue={[candidate, other]}
      onSelect={onSelect}
      onClose={vi.fn()}
    />,
  );
  expect(screen.getByText('Đang xem 1/2')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Ứng viên trước' })).toBeDisabled();
  const next = await step('Chấm lại CV');
  fireEvent.click(next.getByRole('button', { name: 'Sang ứng viên kế tiếp' }));
  fireEvent.click(screen.getByRole('button', { name: 'Ứng viên sau' }));
  fireEvent.click(screen.getByRole('button', { name: /Other Candidate/ }));
  expect(onSelect.mock.calls).toEqual([[other], [other], [other]]);
});

it('closes the menu before the profile on Escape', () => {
  const onClose = vi.fn();
  render(<CandidateDetailModal candidate={candidate} onClose={onClose} />);
  openMenu();
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.queryByRole('button', { name: 'Tải CV' })).toBeNull();
  expect(onClose).not.toHaveBeenCalled();
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(onClose).toHaveBeenCalledOnce();
});

it('saves the CV under the name of the candidate, also when the preview failed', async () => {
  const pdf = new Blob(['%PDF-1.4 test'], { type: 'application/pdf' });
  vi.mocked(fetchCandidateCvBlob)
    .mockRejectedValueOnce(new Error('Network Error'))
    .mockResolvedValue(pdf);
  const create = vi.fn(() => 'blob:cv');
  vi.stubGlobal(
    'URL',
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: vi.fn() }),
  );
  const saved: string[] = [];
  const click = vi
    .spyOn(HTMLAnchorElement.prototype, 'click')
    .mockImplementation(function (this: HTMLAnchorElement) {
      saved.push(this.href + ' ' + this.download);
    });
  render(<CandidateDetailModal candidate={candidate} onClose={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'CV' }));
  expect(await screen.findByText(/Chưa mở được bản xem trước/)).toBeVisible();
  openMenu();
  fireEvent.click(screen.getByRole('button', { name: 'Tải CV' }));
  await waitFor(() => expect(saved).toEqual(['blob:cv CV_TEST_Candidate.pdf']));
  expect(create).toHaveBeenCalledWith(pdf);
  click.mockRestore();
});

it('shows a visible Chấm lại CV button on the toolbar even while PENDING', async () => {
  vi.mocked(reEvaluateCandidate).mockResolvedValue({
    message: 'Đã tiếp nhận yêu cầu đánh giá.',
  });
  const onUpdated = vi.fn();
  render(
    <CandidateDetailModal
      candidate={{ ...candidate, aiStatus: 'PENDING' }}
      onClose={vi.fn()}
      onCandidateUpdated={onUpdated}
    />,
  );
  await step('Đang chấm CV');
  const rescoreBtn = screen.getByRole('button', { name: 'Chấm lại CV' });
  expect(rescoreBtn).toBeEnabled();
  fireEvent.click(rescoreBtn);
  await waitFor(() => expect(reEvaluateCandidate).toHaveBeenCalledWith('test'));
  expect(onUpdated).toHaveBeenCalledWith(
    expect.objectContaining({ id: 'test', aiStatus: 'PENDING' }),
  );
});
