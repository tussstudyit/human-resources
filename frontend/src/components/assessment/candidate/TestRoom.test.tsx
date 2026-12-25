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

beforeEach(() => {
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
            { position: 0, text: 'Câu đầu?', options: ['A1', 'B1'], choice: null },
            { position: 1, text: 'Câu hai?', options: ['A2', 'B2'], choice: 1 },
          ],
        });
      }
      if (path === '/submit')
        test = { ...test, state: 'SUBMITTED', submittedAt: base.opensAt };
      return json(200, { test });
    }),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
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
      { method: 'PUT', path: '/answers/0', body: { choice: 0 } },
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
  expect(saves().at(-1)!.body).toEqual({ choice: 1 });
});

it('ends when the time is over', async () => {
  await enter();
  test = { ...test, state: 'SUBMITTED', timedOut: true, submittedAt: base.opensAt };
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
  await act(() => vi.advanceTimersByTimeAsync(20500));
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
