import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { api } from '@/lib/api';
import ExamAdmin from './ExamAdmin';
import type { ExamResult } from '@/types/assessment';

const at = vi.hoisted(() => ({ url: '' }));
vi.mock('next/navigation', () => ({
  usePathname: () => at.url.split('?')[0],
  useSearchParams: () => new URLSearchParams(at.url.split('?')[1] ?? ''),
}));
const open = vi.fn();
const show = (path = '') => {
  at.url = '/recruitment/bai-thi' + path;
  return render(<ExamAdmin openCandidate={open} />);
};

const question = (id: string, extra = {}) => ({
  id,
  text: 'Nội dung câu ' + id,
  options: ['Một', 'Hai', 'Ba'],
  correct: 1,
  skill: 'React',
  difficulty: 'MEDIUM',
  updatedAt: '2026-12-25T07:00:00.000Z',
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
  analysis: null,
  test: null,
  approved: 0,
  state: 'NONE',
  missing: 0,
  gaps: [],
};
const blueprint = [
  { skill: 'React', required: true, EASY: 2, MEDIUM: 6, HARD: 2 },
  { skill: 'CSS', required: false, EASY: 1, MEDIUM: 1, HARD: 0 },
];
const config = {
  enabled: false,
  questionCount: 12,
  durationMinutes: 30,
  openAfterDays: 1,
  closeAfterDays: 3,
  passPercent: 60,
  skills: ['React', 'CSS'],
  blueprint,
  outdated: false,
};
const count = (
  skill: string,
  status: string,
  difficulty: string,
  n: number,
) => ({
  skill,
  status,
  difficulty,
  count: n,
});
const result = (id: string, extra: Partial<ExamResult> = {}): ExamResult => ({
  candidateId: id,
  name: 'Ứng viên ' + id,
  email: id + '@example.invalid',
  jobId: 'job',
  jobTitle: 'Lập trình viên React',
  cvScore: 70,
  attemptId: 'attempt-' + id,
  number: 1,
  state: 'SUBMITTED',
  opensAt: '2026-12-20T00:00:00Z',
  closesAt: '2026-12-22T00:00:00Z',
  submittedAt: '2026-12-21T00:00:00Z',
  score: 9,
  questionCount: 12,
  needed: 8,
  passPercent: 60,
  passed: true,
  monitoring: { level: 'CLEAR', reasons: [] } as ExamResult['monitoring'],
  skillScores: [{ skill: 'React', correct: 9, total: 12 }],
  supportAt: null,
  notice: null,
  decision: null,
  closed: null,
  interviewAt: null,
  mail: null,
  group: 'PASSED',
  todo: 'INTERVIEW',
  ...extra,
});
const overview = {
  steps: { applied: 9, invited: 7, submitted: 5, passed: 3, interview: 1 },
  todo: { review: 1, interview: 2, confirm: 0, shortJobs: 1, drafts: 2 },
  tabs: { todo: 6, jobs: 1, questions: 25, results: 3 },
};
let jobs: object[];
let rows: ExamResult[];
let counts: object[];
let generation: object | null;
beforeEach(() => {
  vi.restoreAllMocks();
  generation = null;
  jobs = [job];
  rows = [];
  counts = [
    count('React', 'DRAFT', 'MEDIUM', 2),
    count('React', 'APPROVED', 'MEDIUM', 25),
  ];
  vi.spyOn(api, 'get').mockImplementation(async (url) => ({
    data:
      url === '/assessment/jobs'
        ? jobs
        : url === '/assessment/overview'
          ? overview
          : url === '/assessment/results'
            ? rows
            : url === '/assessment/generation'
              ? { generation }
              : {
                  items: [
                    question('A'),
                    question('B', { aiAgrees: false, aiAnswer: 2 }),
                  ],
                  total: 2,
                  pages: 1,
                  counts,
                },
  }));
});

it('bulk-approves only questions whose answer is not in doubt', async () => {
  const post = vi.spyOn(api, 'post').mockResolvedValue({ data: {} });
  show('/thu-vien');
  await screen.findByText('Nội dung câu B');
  expect(screen.getByText(/Cần xem kỹ đáp án/)).toHaveTextContent('chọn C');
  expect(screen.queryByLabelText('Chọn câu: Nội dung câu B')).toBeNull();
  await userEvent.click(screen.getByLabelText(/Tôi đã xem/));
  await userEvent.click(
    screen.getByRole('button', { name: 'Duyệt 1 câu đã chọn' }),
  );
  expect(post).toHaveBeenCalledWith('/assessment/questions/approve', {
    questions: [{ id: 'A', updatedAt: '2026-12-25T07:00:00.000Z' }],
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
  show('/thu-vien');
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
  show('/thu-vien');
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
  show('/thu-vien');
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

it('keeps the counts on the first tab equal to the lists they open', async () => {
  show();
  const week = within(
    await screen.findByRole('region', { name: '7 ngày qua' }),
  );
  expect(week.getAllByRole('listitem').map((x) => x.textContent)).toEqual([
    '91. Nộp CV',
    '72. Đã gửi thư mời thi',
    '53. Đã thi xong',
    '34. Đủ điểm đạt',
    '15. Đã hẹn phỏng vấn',
  ]);
  expect(
    screen.getByRole('link', { name: 'Mở: Đạt, chờ hẹn phỏng vấn' }),
  ).toHaveAttribute('href', '/recruitment/bai-thi/ket-qua?viec=INTERVIEW');
  expect(screen.queryByRole('link', { name: /chờ xác nhận/ })).toBeNull();
  expect(
    screen.getByRole('link', { name: 'Kết quả ứng viên (3)' }),
  ).toHaveAttribute('href', '/recruitment/bai-thi/ket-qua');
});

it('proposes a test from the post, with quotes, and saves it', async () => {
  const analysis = {
    method: 'AI',
    errorCode: null,
    level: 'JUNIOR',
    skills: [
      { skill: 'React', required: true, quote: '2 năm React', foundBy: 'AI' },
      {
        skill: 'Vue',
        required: false,
        quote: 'Vue hoặc Angular',
        foundBy: 'AI',
        oneOf: ['Vue', 'Angular'],
      },
    ],
    dropped: [{ text: 'Giao tiếp tốt', reason: 'SOFT' }],
    outdated: false,
  };
  const post = vi.spyOn(api, 'post').mockImplementation(async (url) => ({
    data: url.endsWith('/analysis')
      ? { analysis }
      : { blueprint: [{ ...blueprint[0], EASY: 5, MEDIUM: 11, HARD: 4 }] },
  }));
  const put = vi.spyOn(api, 'put').mockResolvedValue({ data: {} });
  show('/de-thi');
  await userEvent.click(
    await screen.findByRole('button', { name: 'AI phân tích tin' }),
  );
  expect(await screen.findByText('“2 năm React”')).toBeVisible();
  // Either Vue or Angular: HR has to choose, so it is not in the proposal.
  expect(post).toHaveBeenCalledWith('/assessment/blueprint', {
    skills: [{ skill: 'React', required: true }],
    count: 20,
    level: 'JUNIOR',
  });
  expect(screen.getByRole('button', { name: 'Thêm Vue' })).toBeEnabled();
  expect(screen.getByText('Giao tiếp tốt')).toBeVisible();
  // Medium has enough, easy and hard have none.
  expect(screen.getByText('Thiếu 5 câu dễ, 4 câu khó')).toBeVisible();
  expect(screen.getByLabelText('Bật bài thi')).toBeDisabled();
  expect(screen.getByText('12/20 câu')).toBeVisible();
  await userEvent.click(
    screen.getByRole('button', { name: 'Thêm một câu React' }),
  );
  // 60% of 21 is 12.6, so 13.
  expect(screen.getByText('13/21 câu')).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Lưu đề thi' }));
  await waitFor(() =>
    expect(put).toHaveBeenCalledWith('/assessment/jobs/job/test', {
      enabled: false,
      questionCount: 21,
      durationMinutes: 30,
      openAfterDays: 0,
      closeAfterDays: 7,
      passPercent: 60,
      skills: ['React'],
      blueprint: [
        { skill: 'React', required: true, EASY: 5, MEDIUM: 12, HARD: 4 },
      ],
    }),
  );
});

it('drafts only what is missing for a skill and turns a full test on', async () => {
  jobs = [{ ...job, test: config, state: 'READY' }];
  counts = [
    count('react', 'APPROVED', 'EASY', 2),
    count('react', 'APPROVED', 'MEDIUM', 12),
    count('react', 'APPROVED', 'HARD', 2),
    count('react', 'DRAFT', 'HARD', 1),
    count('CSS', 'APPROVED', 'EASY', 2),
    count('CSS', 'APPROVED', 'MEDIUM', 2),
  ];
  const post = vi.spyOn(api, 'post').mockResolvedValue({
    data: { generation: null },
  });
  const put = vi.spyOn(api, 'put').mockResolvedValue({ data: {} });
  show('/de-thi?tin=job');
  expect(await screen.findByText('Đủ, ít câu để đổi đề')).toBeVisible();
  expect(screen.getByText('Đủ câu')).toBeVisible();
  // Twice 2/6/2, minus 2/12/2 approved and one hard draft.
  await userEvent.click(
    screen.getByRole('button', { name: 'AI soạn thêm 3 câu' }),
  );
  expect(post).toHaveBeenCalledWith('/assessment/generation', {
    skills: ['React'],
    count: 3,
    difficulty: 'MIXED',
    levels: { EASY: 2, MEDIUM: 0, HARD: 1 },
  });
  await userEvent.click(screen.getByLabelText('Bật bài thi'));
  await userEvent.click(screen.getByRole('button', { name: 'Lưu đề thi' }));
  expect(put.mock.calls[0][1]).toMatchObject({ enabled: true });
  expect(await screen.findByText(/Đã bật bài thi/)).toBeVisible();
});

it('says when the post changed and when the AI was not used', async () => {
  jobs = [
    {
      ...job,
      analysis: {
        method: 'RULES',
        errorCode: 'AI_UNAVAILABLE',
        level: 'MIDDLE',
        skills: [],
        dropped: [],
        outdated: true,
      },
      test: { ...config, blueprint: null },
      state: 'SHORT',
      missing: 4,
    },
  ];
  const put = vi.spyOn(api, 'put').mockResolvedValue({ data: {} });
  show('/de-thi');
  expect(await screen.findByText(/đã sửa sau lần phân tích/)).toBeVisible();
  expect(screen.getByText(/AI không trả lời được/)).toBeVisible();
  expect(screen.getByText('Thiếu 4 câu')).toBeVisible();
  // A test without a table is saved as it was, not converted.
  await userEvent.click(screen.getByRole('button', { name: 'Lưu đề thi' }));
  expect(put.mock.calls[0][1]).toMatchObject({
    questionCount: 12,
    skills: ['React', 'CSS'],
  });
  expect(put.mock.calls[0][1]).not.toHaveProperty('blueprint');
});

it('tells which test a draft unblocks and flags doubtful questions', async () => {
  jobs = [
    {
      ...job,
      state: 'SHORT',
      missing: 1,
      gaps: [{ skill: 'React', difficulty: 'MEDIUM', count: 1 }],
    },
  ];
  const get = vi.mocked(api.get).getMockImplementation()!;
  vi.mocked(api.get).mockImplementation(async (url, options) =>
    url === '/assessment/questions'
      ? {
          data: {
            items: [
              question('A'),
              question('C', {
                status: 'APPROVED',
                used: 12,
                correctRate: 8,
                flag: 'CHECK_KEY',
              }),
            ],
            total: 2,
            pages: 1,
            counts,
          },
        }
      : get(url, options),
  );
  show('/thu-vien?trang-thai=APPROVED&ky-nang=React');
  expect(await screen.findByText(/là đủ câu cho đề/)).toHaveTextContent(
    'Lập trình viên React',
  );
  expect(screen.getByText('Kiểm tra lại đáp án')).toBeVisible();
  expect(screen.getByText(/Đã dùng 12 lần, 8% trả lời đúng/)).toBeVisible();
  expect(screen.getByText(/từ 10 lần/)).toBeVisible();
  expect(api.get).toHaveBeenCalledWith(
    '/assessment/questions',
    expect.objectContaining({
      params: expect.objectContaining({ status: 'APPROVED', skill: 'React' }),
    }),
  );
});

it('filters results by the work in the address and sends one interview request', async () => {
  rows = [
    result('A'),
    result('B', {
      group: 'REVIEW',
      todo: 'REVIEW',
      monitoring: {
        level: 'REVIEW',
        reasons: [{ text: 'Rời trang 3 lần' }],
      } as ExamResult['monitoring'],
    }),
  ];
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValue({ data: { mail: { success: true, message: '' } } });
  show('/ket-qua?viec=INTERVIEW');
  await userEvent.click(
    await screen.findByRole('button', { name: 'Ứng viên A' }),
  );
  expect(screen.queryByRole('button', { name: 'Ứng viên B' })).toBeNull();
  const detail = within(
    screen.getByRole('region', { name: 'Kết quả của Ứng viên A' }),
  );
  expect(detail.getByText(/cần 8\/12 câu \(60%\)/)).toBeVisible();
  expect(detail.getByText('React')).toBeVisible();
  await userEvent.type(
    detail.getByLabelText(/Giờ phỏng vấn/),
    '2026-12-28T09:00',
  );
  await userEvent.type(
    detail.getByLabelText('Email người phỏng vấn'),
    'pv@example.invalid',
  );
  await userEvent.click(
    detail.getByRole('button', { name: 'Gửi lịch phỏng vấn' }),
  );
  expect(post).toHaveBeenCalledExactlyOnceWith(
    '/assessment/attempts/attempt-A/interview',
    {
      start: '2026-12-28T02:00:00.000Z',
      interviewer: 'pv@example.invalid',
      interviewType: 'ONLINE',
    },
  );
  await userEvent.click(detail.getByRole('button', { name: /Mở hồ sơ/ }));
  expect(open).toHaveBeenCalledWith('A');
});

it('shows in the row that the newest test mail failed and leads to the resend', async () => {
  const waiting = (
    id: string,
    status: string | null,
    extra: Partial<ExamResult> = {},
  ) =>
    result(id, {
      state: 'OPEN',
      score: null,
      monitoring: null,
      group: 'UNFINISHED',
      todo: null,
      notice: status
        ? ({
            kind: 'OPENED',
            status,
            detail: '',
            sentAt: status === 'SENT' ? '2026-12-20T00:00:00Z' : null,
          } as ExamResult['notice'])
        : null,
      ...extra,
    });
  rows = [
    waiting('Hỏng', 'FAILED'),
    waiting('Chưa rõ', 'UNKNOWN'),
    waiting('Trễ', 'FAILED', { state: 'MISSED' }),
    waiting('Đã gửi', 'SENT'),
    waiting('Đang gửi lại', 'WAITING'),
    waiting('Chưa có thư', null),
    waiting('Đã thi', 'FAILED', { state: 'SUBMITTED' }),
    waiting('Đã đóng', 'FAILED', { closed: 'REJECTED' }),
  ];
  const post = vi.spyOn(api, 'post');
  open.mockClear();
  show('/ket-qua');
  const row = async (id: string) =>
    within(
      (await screen.findByRole('button', { name: 'Ứng viên ' + id })).closest(
        'tr',
      )!,
    );
  // jsdom applies no breakpoints, so the narrow and the wide text both count.
  expect((await row('Hỏng')).getAllByText(/gửi không thành công/)).toHaveLength(
    2,
  );
  expect(
    (await row('Chưa rõ')).getAllByText(/chưa rõ đã tới hay chưa/),
  ).toHaveLength(2);
  expect((await row('Trễ')).getAllByText('Mở hồ sơ')).toHaveLength(2);
  for (const id of [
    'Đã gửi',
    'Đang gửi lại',
    'Chưa có thư',
    'Đã thi',
    'Đã đóng',
  ])
    expect((await row(id)).queryByText(/Thư gần nhất/)).toBeNull();
  await userEvent.click(
    (await row('Hỏng')).getAllByText('Mở hồ sơ để gửi lại')[0],
  );
  expect(open).toHaveBeenCalledExactlyOnceWith('Hỏng');
  expect(post).not.toHaveBeenCalled();
});

it('tells an automatic turn-down apart and opens it again with a reason', async () => {
  const late = (id: string, extra: Partial<ExamResult>) =>
    result(id, {
      state: 'MISSED',
      score: null,
      monitoring: null,
      group: 'UNFINISHED',
      todo: null,
      ...extra,
    });
  rows = [
    late('Tự loại', {
      closed: 'REJECTED',
      autoClosed: true,
      notice: { kind: 'EXPIRED', status: 'FAILED', detail: '', sentAt: null },
    }),
    late('HR loại', { closed: 'REJECTED' }),
    late('Cần xem', {}),
  ];
  const post = vi.spyOn(api, 'post').mockResolvedValue({ data: {} });
  show('/ket-qua');
  await userEvent.click(
    await screen.findByRole('button', { name: 'Ứng viên HR loại' }),
  );
  expect(screen.queryByRole('button', { name: /Gia hạn/ })).toBeNull();
  expect(screen.getAllByText('Quá hạn chưa thi, cần HR xem')).toHaveLength(2);
  expect(screen.getAllByText('Mở hồ sơ để gửi lại')).toHaveLength(2);
  await userEvent.click(
    screen.getByRole('button', { name: 'Ứng viên Tự loại' }),
  );
  const detail = within(
    screen.getByRole('region', { name: 'Kết quả của Ứng viên Tự loại' }),
  );
  expect(detail.getByText('Tự loại do quá hạn làm bài')).toBeVisible();
  await userEvent.click(
    detail.getByRole('button', { name: 'Gia hạn và mở lại hồ sơ' }),
  );
  expect(detail.getByText(/Gửi thư nhắc/)).toBeVisible();
  expect(post).not.toHaveBeenCalled();
});

it('offers no invitation before warnings are accepted, and mails a fail only on request', async () => {
  rows = [
    result('B', {
      group: 'REVIEW',
      todo: 'REVIEW',
      monitoring: {
        level: 'REVIEW',
        reasons: [{ text: 'Rời trang 3 lần' }],
      } as ExamResult['monitoring'],
    }),
    result('C', { group: 'FAILED', todo: 'CONFIRM', passed: false, score: 2 }),
  ];
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValue({ data: { decided: true, mail: null } });
  show('/ket-qua');
  await userEvent.click(
    await screen.findByRole('button', { name: 'Ứng viên B' }),
  );
  expect(screen.getByText('Rời trang 3 lần')).toBeVisible();
  expect(screen.queryByRole('form', { name: 'Gửi lịch phỏng vấn' })).toBeNull();
  await userEvent.click(
    screen.getByRole('button', { name: 'Chấp nhận kết quả' }),
  );
  await userEvent.click(
    screen.getByRole('button', { name: 'Chấp nhận kết quả' }),
  );
  expect(post).toHaveBeenLastCalledWith(
    '/assessment/attempts/attempt-B/decision',
    expect.objectContaining({ decision: 'ACCEPTED', notify: false }),
  );
  await userEvent.click(screen.getByRole('button', { name: 'Ứng viên C' }));
  await userEvent.click(
    screen.getByRole('button', { name: 'Xác nhận không đạt và gửi thư' }),
  );
  expect(screen.getByText(/C@example.invalid/)).toBeVisible();
  expect(post).toHaveBeenCalledTimes(1);
  await userEvent.click(
    screen.getByRole('button', { name: 'Xác nhận không đạt và gửi thư' }),
  );
  expect(post).toHaveBeenLastCalledWith(
    '/assessment/attempts/attempt-C/decision',
    expect.objectContaining({ decision: 'NOT_PASSED', notify: true }),
  );
});
