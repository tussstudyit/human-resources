import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { api } from '@/lib/api';
import InterviewPlan from '../InterviewPlan';

vi.mock('@/lib/api', () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn() },
}));
const question = (n: number) => ({
  id: 'q' + n,
  position: n,
  text: `Bạn đã tối ưu truy vấn số ${n} thế nào?`,
  expectedPoints: ['Nêu số liệu', 'Nêu vai trò'],
  prepSeconds: 30,
  maxSeconds: 90,
  maxTakes: 2,
});
const draft = {
  id: 's1',
  status: 'DRAFT',
  errorCode: null as string | null,
  deadline: null as string | null,
  createdAt: '2026-12-25T00:00:00Z',
  questions: [question(1), question(2), question(3)],
};
beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.restoreAllMocks());

it('creates a session and shows the three AI drafts for editing', async () => {
  vi.mocked(api.get).mockResolvedValue({ data: [] });
  vi.mocked(api.post).mockResolvedValue({ data: draft });
  render(<InterviewPlan id="c1" />);
  fireEvent.click(await screen.findByText('Tạo buổi phỏng vấn'));
  expect(await screen.findAllByLabelText('Nội dung câu hỏi')).toHaveLength(3);
  expect(vi.mocked(api.post).mock.calls[0][0]).toBe(
    '/recruitment/candidates/c1/interviews',
  );
});

it.each(['AI_UNAVAILABLE', 'AI_MODEL_MISSING', 'AI_OUTPUT_INVALID', 'NO_FOCUS'])(
  'says that AI failed (%s) and still lets HR type a question',
  async (errorCode) => {
    vi.mocked(api.get).mockResolvedValue({
      data: [{ ...draft, errorCode, questions: [] }],
    });
    vi.mocked(api.patch).mockResolvedValue({
      data: { ...draft, errorCode, questions: [question(1)] },
    });
    render(<InterviewPlan id="c1" />);
    expect(await screen.findByText(/Hãy tự nhập câu hỏi/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Nội dung câu hỏi'), {
      target: { value: 'Bạn xử lý lỗi trên máy chủ ra sao?' },
    });
    fireEvent.change(screen.getByLabelText(/Ý cần có/), {
      target: { value: 'Xem log\n\n Khoanh vùng ' },
    });
    fireEvent.click(screen.getByText('Lưu nháp'));
    expect(await screen.findByText('Đã lưu nháp.')).toBeInTheDocument();
    expect(api.patch).toHaveBeenCalledWith('/recruitment/interviews/s1', {
      questions: [
        {
          text: 'Bạn xử lý lỗi trên máy chủ ra sao?',
          expectedPoints: ['Xem log', 'Khoanh vùng'],
        },
      ],
    });
  },
);

it('requires a deadline, sends it in Vietnam time and locks after approval', async () => {
  vi.mocked(api.get).mockResolvedValue({ data: [draft] });
  vi.mocked(api.patch).mockResolvedValue({
    data: {
      ...draft,
      status: 'APPROVED',
      deadline: '2099-01-02T02:30:00.000Z',
    },
  });
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
  render(<InterviewPlan id="c1" />);
  const approve = await screen.findByText('Duyệt và khóa câu hỏi');
  fireEvent.click(approve);
  expect(screen.getByRole('alert')).toHaveTextContent('Hãy chọn hạn nộp');
  expect(api.patch).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText(/Hạn nộp/), {
    target: { value: '2099-01-02T09:30' },
  });
  fireEvent.click(approve);
  expect(await screen.findByText(/câu hỏi đã khóa/)).toBeInTheDocument();
  expect(confirm).toHaveBeenCalledOnce();
  expect(vi.mocked(api.patch).mock.calls[0][1]).toMatchObject({
    deadline: '2099-01-02T02:30:00.000Z',
    approve: true,
  });
  expect(screen.queryByLabelText('Nội dung câu hỏi')).toBeNull();
  expect(screen.queryByText('Tạo buổi phỏng vấn')).toBeNull();
});

it('blocks a question with fewer than two expected points', async () => {
  vi.mocked(api.get).mockResolvedValue({ data: [draft] });
  render(<InterviewPlan id="c1" />);
  fireEvent.change((await screen.findAllByLabelText(/Ý cần có/))[1], {
    target: { value: 'Chỉ một ý' },
  });
  fireEvent.click(screen.getByText('Lưu nháp'));
  expect(screen.getByRole('alert')).toHaveTextContent('Câu 2');
  expect(api.patch).not.toHaveBeenCalled();
});

it('allows at most five questions and offers a new session after expiry', async () => {
  vi.mocked(api.get).mockResolvedValue({ data: [draft] });
  const view = render(<InterviewPlan id="c1" />);
  fireEvent.click(await screen.findByText('Thêm câu hỏi'));
  fireEvent.click(screen.getByText('Thêm câu hỏi'));
  expect(screen.getAllByLabelText('Nội dung câu hỏi')).toHaveLength(5);
  expect(screen.queryByText('Thêm câu hỏi')).toBeNull();
  view.unmount();
  vi.mocked(api.get).mockResolvedValue({
    data: [{ ...draft, status: 'APPROVED', deadline: '2020-01-01T00:00:00Z' }],
  });
  render(<InterviewPlan id="c1" />);
  await waitFor(() =>
    expect(screen.getByText('Tạo buổi phỏng vấn')).toBeInTheDocument(),
  );
  expect(screen.getByText(/Đã hết hạn nộp/)).toBeInTheDocument();
});

it('shows submitted answers, camera metrics as reference and alternative requests', async () => {
  const answer = {
    id: 'a1',
    take: 2,
    duration: 41.3,
    updatedAt: '2026-12-25T00:00:00Z',
    metrics: { samples: 100, forward: 80, stable: 70, absent: 1, multiple: 0 },
  };
  vi.mocked(api.get).mockImplementation(async (url) =>
    url.includes('/answers/')
      ? { data: new Blob() }
      : {
          data: [
            {
              ...draft,
              status: 'APPROVED',
              deadline: '2099-01-01T00:00:00Z',
              alternative: 'TEXT',
              alternativeNote: 'Camera hỏng',
              questions: [
                { ...question(1), answers: [answer] },
                { ...question(2), answers: [] },
              ],
            },
          ],
        },
  );
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
  render(<InterviewPlan id="c1" />);
  expect(await screen.findByText(/Đã gửi 1\/2 câu/)).toBeInTheDocument();
  expect(screen.getByText(/trả lời bằng văn bản/)).toBeInTheDocument();
  expect(screen.getByText(/Camera hỏng/)).toBeInTheDocument();
  expect(api.get).toHaveBeenCalledTimes(1);
  const details = screen.getByText(/Xem câu trả lời/).closest('details')!;
  details.open = true;
  fireEvent(details, new Event('toggle'));
  expect(await screen.findByText(/không tính điểm/)).toBeInTheDocument();
  expect(screen.getByText(/Nhìn về camera 80%/)).toBeInTheDocument();
  expect(vi.mocked(api.get).mock.calls.map(([url]) => url)).toContain(
    '/recruitment/interviews/s1/answers/a1/video',
  );
});

it('cancels an open session after confirmation and offers a new one', async () => {
  vi.mocked(api.get).mockResolvedValue({ data: [draft] });
  vi.mocked(api.post).mockResolvedValue({
    data: { ...draft, status: 'CANCELLED' },
  });
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  render(<InterviewPlan id="c1" />);
  fireEvent.click(await screen.findByText('Hủy buổi phỏng vấn này'));
  expect(api.post).not.toHaveBeenCalled();
  confirm.mockReturnValue(true);
  fireEvent.click(screen.getByText('Hủy buổi phỏng vấn này'));
  expect(await screen.findByText('Tạo buổi phỏng vấn')).toBeInTheDocument();
  expect(api.post).toHaveBeenCalledWith('/recruitment/interviews/s1/cancel');
});
