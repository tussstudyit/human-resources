import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { api } from '@/lib/api';
import type { Attempt } from '@/types/assessment';
import AttemptReview from './AttemptReview';

const attempt: Attempt = {
  id: 'a1',
  number: 1,
  status: 'SUBMITTED',
  missed: false,
  opensAt: '2026-12-25T17:00:00.000Z',
  closesAt: '2099-12-28T16:59:59.999Z',
  durationMinutes: 30,
  questionCount: 2,
  cameraRequired: true,
  startedAt: '2026-12-26T01:00:00.000Z',
  expiresAt: '2026-12-26T01:30:00.000Z',
  submittedAt: '2026-12-26T01:30:00.000Z',
  submitReason: 'TIMEOUT',
  paper: [
    {
      id: 'q',
      text: 'Câu đầu?',
      options: ['Đúng', 'Sai'],
      correct: 0,
      skill: 'React',
      difficulty: 'EASY',
    },
    {
      id: 'r',
      text: 'Câu hai?',
      options: ['Đúng', 'Sai'],
      correct: 0,
      skill: 'React',
      difficulty: 'EASY',
    },
  ],
  score: 1,
  sessions: 1,
  supportNote: null,
  supportAt: null,
  answers: [{ position: 0, choice: 0, firstAt: '2026-12-26T01:05:00.000Z' }],
  changes: [],
  events: [
    {
      id: 'e',
      type: 'TAB_HIDDEN',
      at: '2026-12-26T01:10:00.000Z',
      durationMs: 20000,
    },
  ],
  photosRemovedAt: null,
  notices: [
    {
      id: 'n1',
      kind: 'SCHEDULED',
      status: 'WAITING',
      detail: 'NOT_CONFIGURED',
      sentAt: null,
    },
    {
      id: 'n2',
      kind: 'OPENED',
      status: 'UNKNOWN',
      detail: 'NO_RESULT',
      sentAt: null,
    },
  ],
  photos: [{ id: 'p', reason: 'START', at: '2026-12-26T01:00:01.000Z' }],
  monitoring: {
    level: 'REVIEW',
    reasons: [
      { level: 'REVIEW', text: 'Rời khỏi trang thi 1 lần, tổng 20 giây.' },
    ],
  },
};
let attempts: Attempt[];
beforeEach(() => {
  vi.restoreAllMocks();
  attempts = [attempt];
  vi.spyOn(api, 'get').mockImplementation(async () => ({
    data: { testEnabled: true, attempts },
  }));
});

it('shows the score, each answer and that it is apart from the CV score', async () => {
  render(<AttemptReview candidateId="c" />);
  expect(await screen.findByText(/đúng 1\/2 câu/)).toHaveTextContent('50%');
  expect(screen.getByText(/không cộng vào điểm CV/)).toBeVisible();
  await userEvent.click(screen.getByText('Xem từng câu'));
  expect(screen.getByText(/đáp án đúng\) \(ứng viên chọn/)).toBeVisible();
  expect(screen.getByText('Không trả lời.')).toBeVisible();
});

it('sends an extension in Vietnamese time with its reason', async () => {
  attempts = [
    { ...attempt, status: 'SCHEDULED', missed: true, paper: null, score: null },
  ];
  const post = vi.spyOn(api, 'post').mockResolvedValue({ data: {} });
  render(<AttemptReview candidateId="c" />);
  expect(await screen.findByText(/không vào thi/)).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Mở sớm' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Cho thi lại' })).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Gia hạn' }));
  const until = screen.getByLabelText('Hạn mới (giờ Việt Nam)');
  await userEvent.type(until, '2027-01-02T09:30');
  await userEvent.type(screen.getByLabelText('Lý do'), 'Ứng viên bị ốm');
  await userEvent.click(screen.getByRole('button', { name: 'Gia hạn' }));
  expect(post).toHaveBeenCalledWith('/assessment/attempts/a1/changes', {
    action: 'EXTEND',
    closesAt: '2027-01-02T02:30:00.000Z',
    reason: 'Ứng viên bị ốm',
  });
});

it('explains the level and says that signs are not proof', async () => {
  render(<AttemptReview candidateId="c" />);
  expect(await screen.findByText('Cần xem')).toBeVisible();
  expect(screen.getByText(/Rời khỏi trang thi 1 lần/)).toBeVisible();
  expect(screen.getByText(/không phải bằng chứng gian lận/)).toBeVisible();
  await userEvent.click(screen.getByText('Dòng thời gian (1)'));
  expect(screen.getByText(/Chuyển tab hoặc thu nhỏ trang/)).toHaveTextContent(
    '08:10:00',
  );
  // No picture is fetched before HR opens the list.
  expect(api.get).toHaveBeenCalledTimes(1);
});

it('shows what became of each mail and lets HR repeat an unclear one', async () => {
  const post = vi.spyOn(api, 'post').mockResolvedValue({ data: {} });
  render(<AttemptReview candidateId="c" />);
  expect(await screen.findByText(/chưa cấu hình gửi thư/)).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Gửi lại' }));
  expect(post).toHaveBeenCalledWith('/assessment/notices/n2/resend');
});
