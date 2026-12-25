import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { CandidateTest } from '@/types/assessment';
import TestInvitation from './TestInvitation';
import TestRoom from './TestRoom';

const id = '11111111-1111-4111-8111-111111111111';
const base: CandidateTest = {
  state: 'OPEN',
  opensAt: '2026-12-25T17:00:00.000Z',
  closesAt: '2026-12-28T16:59:59.999Z',
  opensInMs: 0,
  durationMinutes: 30,
  questionCount: 2,
  cameraRequired: false,
  supportRequested: false,
  submittedAt: null,
  timedOut: false,
  remainingMs: null,
};
let test: CandidateTest;
let requests: { method: string; path: string; body?: unknown }[];
/** Set to make the next requests to a path fail: 'network' or a response. */
let broken: Record<string, 'network' | { status: number; body: object }>;
const json = (status: number, body: object) =>
  new Response(JSON.stringify(body), { status });

let full: Element | null;
let focused: boolean;
beforeEach(() => {
  full = null;
  focused = true;
  Object.defineProperties(document, {
    fullscreenEnabled: { configurable: true, value: true },
    fullscreenElement: { configurable: true, get: () => full },
    exitFullscreen: {
      configurable: true,
      value: async () => void (full = null),
    },
  });
  document.documentElement.requestFullscreen = async () => {
    full = document.documentElement;
  };
  vi.spyOn(document, 'hasFocus').mockImplementation(() => focused);
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Chrome/143 Edg/143');
  vi.useFakeTimers({ shouldAdvanceTime: true });
  test = { ...base };
  requests = [];
  broken = {};
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      const path = url.split('/test')[1];
      requests.push({
        method: init.method!,
        path,
        body: init.body && JSON.parse(String(init.body)),
      });
      const failure = broken[path];
      if (failure === 'network') throw new TypeError('offline');
      if (failure) return json(failure.status, failure.body);
      if (path === '/start') {
        test = { ...test, state: 'IN_PROGRESS', remainingMs: 1800000 };
        return json(200, {
          session: 'key',
          test,
          questions: [
            {
              position: 0,
              text: 'Câu đầu?',
              options: ['A1', 'B1'],
              choice: null,
            },
            { position: 1, text: 'Câu hai?', options: ['A2', 'B2'], choice: 1 },
          ],
        });
      }
      if (path === '/submit')
        test = { ...test, state: 'SUBMITTED', submittedAt: base.opensAt };
      if (path === '/events')
        return test.state === 'IN_PROGRESS'
          ? json(200, { remainingMs: test.remainingMs })
          : json(409, { code: 'TEST_CLOSED', message: 'x' });
      return json(200, { test });
    }),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const enter = async () => {
  render(<TestRoom id={id} token="t" />);
  fireEvent.click(await screen.findByRole('checkbox'));
  fireEvent.click(screen.getByRole('button', { name: /Bắt đầu|Làm tiếp/ }));
  await screen.findByRole('timer');
};
const saves = () => requests.filter((r) => r.method === 'PUT');

it('shows saved answers, saves each choice and submits after a confirmation', async () => {
  await enter();
  expect(screen.getByRole('timer')).toHaveTextContent('30:00');
  expect(
    screen.getByRole('button', { name: 'Câu 2, đã trả lời' }),
  ).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Nộp bài' }));
  expect(screen.getByRole('alertdialog')).toHaveTextContent(
    'Còn 1 câu chưa trả lời',
  );
  fireEvent.click(screen.getByLabelText('A. A1'));
  await vi.waitFor(() =>
    expect(saves()).toEqual([
      {
        method: 'PUT',
        path: '/answers/0',
        body: { choice: 0, ago: expect.any(Number) },
      },
    ]),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Nộp bài ngay' }));
  expect(await screen.findByText(/Bạn đã nộp bài thành công/)).toBeVisible();
});

it('keeps the last choice while offline and sends it when the network is back', async () => {
  await enter();
  broken['/answers/0'] = 'network';
  fireEvent.click(screen.getByLabelText('A. A1'));
  expect(await screen.findByText(/1 câu chưa lưu/)).toBeVisible();
  fireEvent.click(screen.getByLabelText('B. B1'));
  delete broken['/answers/0'];
  await act(() => vi.advanceTimersByTimeAsync(2500));
  expect(await screen.findByText(/đều được lưu/)).toBeVisible();
  expect(saves().at(-1)!.body).toMatchObject({ choice: 1 });
});

it('still saves a choice made after a failed submission', async () => {
  await enter();
  broken['/submit'] = 'network';
  fireEvent.click(screen.getByRole('button', { name: 'Nộp bài' }));
  fireEvent.click(screen.getByRole('button', { name: 'Nộp bài ngay' }));
  await vi.waitFor(() =>
    expect(requests.some((r) => r.path === '/submit')).toBe(true),
  );
  await act(() => vi.advanceTimersByTimeAsync(500));
  delete broken['/submit'];
  fireEvent.click(screen.getByLabelText('B. B1'));
  await act(() => vi.advanceTimersByTimeAsync(2500));
  expect(saves()).toMatchObject([{ path: '/answers/0', body: { choice: 1 } }]);
});

it('ends when the time is over', async () => {
  await enter();
  test = {
    ...test,
    state: 'SUBMITTED',
    timedOut: true,
    submittedAt: base.opensAt,
  };
  await act(() => vi.advanceTimersByTimeAsync(1801000));
  expect(await screen.findByText(/Đã hết giờ/)).toBeVisible();
  expect(screen.queryByRole('radio')).toBeNull();
});

it('stops when the test is opened in another window', async () => {
  await enter();
  broken['/answers/0'] = {
    status: 409,
    body: { code: 'OTHER_SESSION', message: 'x' },
  };
  fireEvent.click(screen.getByLabelText('A. A1'));
  expect(await screen.findByRole('alert')).toHaveTextContent('cửa sổ khác');
  expect(screen.queryByRole('timer')).toBeNull();
});

it('takes added time from the server', async () => {
  await enter();
  test = { ...test, remainingMs: 2700000 };
  await act(() => vi.advanceTimersByTimeAsync(10500));
  expect(screen.getByRole('timer')).toHaveTextContent(/^4[45]:/);
});

it('opens the door by itself at the right time, and sends a support request', async () => {
  test = { ...base, state: 'WAITING', opensInMs: 60000 };
  render(<TestInvitation id={id} token="t" />);
  expect(await screen.findByText(/Chưa tới giờ/)).toBeVisible();
  expect(screen.queryByRole('link')).toBeNull();
  fireEvent.change(screen.getByLabelText('Bạn cần hỗ trợ gì?'), {
    target: { value: 'Tôi không có camera' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Gửi yêu cầu' }));
  await vi.waitFor(() =>
    expect(requests).toContainEqual({
      method: 'POST',
      path: '/support',
      body: { note: 'Tôi không có camera' },
    }),
  );
  test = base;
  await act(() => vi.advanceTimersByTimeAsync(61500));
  expect(await screen.findByRole('link')).toHaveAttribute(
    'href',
    `/bai-kiem-tra#${id}/t`,
  );
});

const signs = () =>
  requests
    .filter((r) => r.path === '/events')
    .flatMap((r) => (r.body as { events: { type: string }[] }).events);

it('hides the question while the candidate is away, and reports how long', async () => {
  await enter();
  focused = false;
  await act(() => vi.advanceTimersByTimeAsync(3000));
  expect(screen.queryByText('Câu đầu?')).toBeNull();
  expect(screen.getByRole('alert')).toHaveTextContent('Đồng hồ vẫn chạy');
  expect(screen.getByRole('timer')).toHaveTextContent('29:');
  focused = true;
  await act(() => vi.advanceTimersByTimeAsync(1000));
  expect(screen.getByText('Câu đầu?')).toBeVisible();
  full = null;
  fireEvent(document, new Event('fullscreenchange'));
  expect(await screen.findByText(/thoát toàn màn hình/)).toBeVisible();
  fireEvent.click(
    screen.getByRole('button', { name: 'Quay lại toàn màn hình' }),
  );
  await act(() => vi.advanceTimersByTimeAsync(11000));
  expect(screen.getByText('Câu đầu?')).toBeVisible();
  const sent = signs();
  expect([...new Set(sent.map((s) => s.type))]).toEqual([
    'FOCUS_LOST',
    'FULLSCREEN_EXIT',
  ]);
  expect(sent.findLast((s) => s.type === 'FOCUS_LOST')).toMatchObject({
    duration: expect.any(Number),
  });
});

it('blocks copying and the context menu, and reports them', async () => {
  await enter();
  expect(fireEvent.copy(screen.getByText('Câu đầu?'))).toBe(false);
  expect(fireEvent.contextMenu(screen.getByText('Câu đầu?'))).toBe(false);
  expect(fireEvent.keyDown(document.body, { key: 'p', ctrlKey: true })).toBe(
    false,
  );
  await act(() => vi.advanceTimersByTimeAsync(10500));
  expect(
    signs()
      .map((s) => s.type)
      .sort(),
  ).toEqual(['CONTEXT_MENU', 'COPY', 'PRINT']);
});

it('needs consent and a camera when HR did not waive it', async () => {
  test.cameraRequired = true;
  render(<TestRoom id={id} token="t" />);
  const button = await screen.findByRole('button', { name: /Bật camera/ });
  expect(button).toBeDisabled();
  expect(screen.getByText(/Không quay video, không ghi âm/)).toBeVisible();
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(button);
  // This environment has no camera.
  expect(await screen.findByRole('alert')).toHaveTextContent('camera');
  expect(screen.queryByRole('button', { name: /Bắt đầu/ })).toBeNull();
  expect(requests.some((r) => r.path === '/start')).toBe(false);
});

it('sends people on a phone to a computer', async () => {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('iPhone Mobile');
  render(<TestRoom id={id} token="t" />);
  expect(await screen.findByRole('alert')).toHaveTextContent('máy tính');
  expect(screen.queryByRole('button')).toBeNull();
});
