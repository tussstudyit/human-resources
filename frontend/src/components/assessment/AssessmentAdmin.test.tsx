import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { api } from '@/lib/api';
import AssessmentAdmin from './AssessmentAdmin';

const question = (id: string, extra = {}) => ({
  id,
  text: 'Nội dung câu ' + id,
  options: ['Một', 'Hai', 'Ba'],
  correct: 1,
  skill: 'React',
  difficulty: 'MEDIUM',
  status: 'DRAFT',
  source: 'AI',
  aiAgrees: true,
  aiAnswer: 1,
  ...extra,
});
const job = {
  id: 'job',
  title: 'Lập trình viên React',
  status: 'OPEN',
  suggestedSkills: ['React'],
  test: null,
  approved: 0,
};
let generation: object | null;
beforeEach(() => {
  vi.restoreAllMocks();
  generation = null;
  vi.spyOn(api, 'get').mockImplementation(async (url) => ({
    data:
      url === '/assessment/jobs'
        ? [job]
        : url === '/assessment/generation'
          ? { generation }
          : {
              items: [
                question('A'),
                question('B', { aiAgrees: false, aiAnswer: 2 }),
              ],
              total: 2,
              pages: 1,
              counts: [
                { skill: 'React', status: 'DRAFT', count: 2 },
                { skill: 'React', status: 'APPROVED', count: 25 },
              ],
            },
  }));
});

it('bulk-approves only questions whose answer is not in doubt', async () => {
  const post = vi.spyOn(api, 'post').mockResolvedValue({ data: {} });
  render(<AssessmentAdmin />);
  await screen.findByText('Nội dung câu B');
  expect(screen.getByText(/Cần xem kỹ đáp án/)).toHaveTextContent('chọn C');
  expect(screen.queryByLabelText('Chọn câu: Nội dung câu B')).toBeNull();
  await userEvent.click(screen.getByLabelText(/Tôi đã xem/));
  await userEvent.click(
    screen.getByRole('button', { name: 'Duyệt 1 câu đã chọn' }),
  );
  expect(post).toHaveBeenCalledWith('/assessment/questions/approve', {
    ids: ['A'],
  });
});

it('offers both ways to add questions and sends the skills of the job', async () => {
  const post = vi.spyOn(api, 'post').mockImplementation(async () => {
    generation = {
      status: 'RUNNING',
      target: 40,
      created: 3,
      disagreed: 1,
      duplicates: 0,
      invalid: 0,
    };
    return { data: { generation } };
  });
  render(<AssessmentAdmin />);
  await screen.findByText('Nội dung câu A');
  expect(screen.getByRole('button', { name: 'Thêm câu hỏi' })).toBeEnabled();
  await userEvent.click(screen.getByRole('button', { name: 'AI tạo câu hỏi' }));
  await userEvent.selectOptions(
    screen.getByLabelText('Theo tin tuyển dụng'),
    'job',
  );
  await userEvent.click(screen.getByRole('button', { name: 'Tạo bộ câu hỏi' }));
  expect(post).toHaveBeenCalledWith('/assessment/generation', {
    skills: ['React'],
    count: 40,
    difficulty: 'MIXED',
  });
  expect(await screen.findByText('3/40 câu nháp')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Dừng' })).toBeEnabled();
});

it('requires a marked answer and ignores unused option boxes', async () => {
  const post = vi.spyOn(api, 'post').mockResolvedValue({ data: {} });
  render(<AssessmentAdmin />);
  await screen.findByText('Nội dung câu A');
  await userEvent.click(screen.getByRole('button', { name: 'Thêm câu hỏi' }));
  const panel = within(screen.getByRole('region', { name: 'Thêm câu hỏi' }));
  await userEvent.type(
    panel.getByLabelText('Câu hỏi'),
    'Hook là gì trong React?',
  );
  await userEvent.type(panel.getByLabelText('Lựa chọn A'), 'Hàm');
  await userEvent.type(panel.getByLabelText('Lựa chọn B'), 'Thẻ');
  await userEvent.click(panel.getByRole('button', { name: 'Lưu câu hỏi' }));
  expect(panel.getByRole('alert')).toHaveTextContent('Hãy chọn đáp án đúng');
  expect(post).not.toHaveBeenCalled();
  await userEvent.click(panel.getByLabelText('Đáp án đúng là A'));
  await userEvent.click(panel.getByRole('button', { name: 'Lưu câu hỏi' }));
  expect(post).toHaveBeenCalledWith('/assessment/questions', {
    text: 'Hook là gì trong React?',
    options: ['Hàm', 'Thẻ'],
    correct: 0,
    skill: 'React',
    difficulty: 'MEDIUM',
  });
});

it('previews a file with the faulty rows before saving anything', async () => {
  const post = vi.spyOn(api, 'post').mockImplementation(async (_url, body) => ({
    data: {
      saved: (body as FormData).get('save') === 'true' ? 1 : 0,
      rows: [
        { row: 2, text: 'x', question: question('Tệp') },
        { row: 3, text: 'y', error: 'Có hai lựa chọn giống nhau.' },
      ],
    },
  }));
  render(<AssessmentAdmin />);
  await screen.findByText('Nội dung câu A');
  await userEvent.click(screen.getByRole('button', { name: 'Thêm câu hỏi' }));
  await userEvent.upload(
    screen.getByLabelText('Tệp câu hỏi'),
    new File(['x'], 'cau-hoi.csv', { type: 'text/csv' }),
  );
  expect(
    await screen.findByText('Dòng 3: Có hai lựa chọn giống nhau.'),
  ).toBeVisible();
  expect((post.mock.calls[0][1] as FormData).get('save')).toBe('false');
  await userEvent.click(
    screen.getByRole('button', { name: 'Nhập 1 câu hợp lệ' }),
  );
  expect(
    await screen.findByText(/Đã thêm 1 câu ở trạng thái nháp/),
  ).toBeVisible();
});

it('warns when the bank is small and saves the test settings', async () => {
  const put = vi.spyOn(api, 'put').mockResolvedValue({ data: {} });
  render(<AssessmentAdmin />);
  await screen.findByText('Nội dung câu A');
  await userEvent.click(
    screen.getByRole('button', { name: 'Đề thi theo vị trí' }),
  );
  expect(await screen.findByText(/Có 25 câu đã duyệt/)).toHaveTextContent('40');
  await userEvent.click(screen.getByLabelText('Bật bài thi'));
  await userEvent.click(screen.getByRole('button', { name: 'Lưu cấu hình' }));
  await waitFor(() =>
    expect(put).toHaveBeenCalledWith('/assessment/jobs/job/test', {
      enabled: true,
      questionCount: 20,
      durationMinutes: 30,
      openAfterDays: 1,
      closeAfterDays: 3,
      skills: ['React'],
    }),
  );
  expect(await screen.findByText(/Đã bật bài thi/)).toBeVisible();
});
