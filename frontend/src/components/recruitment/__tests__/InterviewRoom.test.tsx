import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import InterviewRoom from '../InterviewRoom';
import { videoBitrate } from '../useClipRecorder';
import { AUDIBLE, loudness } from '../useMicLevel';

const mic = vi.hoisted(() => ({ heard: true }));
vi.mock('@/lib/api', () => ({ API_URL: 'http://api', api: {} }));
vi.mock('../InterviewCameraStudio', () => ({
  default: () => <p>Video giới thiệu cũ</p>,
}));
vi.mock('../useMicLevel', async (original) => ({
  ...(await original<typeof import('../useMicLevel')>()),
  useMicLevel: () => ({ level: 0.1, heard: mic.heard }),
}));
const stream = {} as MediaStream;
vi.mock('../CameraStage', async () => {
  const { useEffect, useState } = await import('react');
  return {
    default: function Stage({
      children,
    }: {
      children: (s: unknown) => ReactNode;
    }) {
      const [n, tick] = useState(0);
      useEffect(() => {
        const t = setInterval(() => tick((x) => x + 1), 100);
        return () => clearInterval(t);
      }, []);
      const sample = {
        count: 1,
        light: true,
        center: true,
        forward: true,
        blink: 0,
        x: 0.5,
        y: 0.5,
        n,
      };
      return <div>{children({ stream, sample, ready: true })}</div>;
    },
  };
});

const question = (n: number, more = {}) => ({
  id: 'q' + n,
  position: n,
  text: `Nội dung câu ${n}?`,
  prepSeconds: 30,
  maxSeconds: 90,
  maxTakes: 2,
  submitted: false,
  takesUsed: 0,
  canRecord: true,
  ...more,
});
const interview = (...questions: object[]) => ({
  interview: {
    id: 's',
    status: 'APPROVED',
    deadline: '2099-01-02T02:30:00Z',
    alternative: null,
    questions,
  },
});
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });
const server = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
const posts = () =>
  server.mock.calls
    .filter(([, init]) => init?.method === 'POST')
    .map(([url]) => url.replace('http://api/recruitment/candidates/c', ''));

beforeEach(() => {
  vi.useFakeTimers();
  mic.heard = true;
  server.mockReset();
  vi.stubGlobal('fetch', server);
  URL.createObjectURL = vi.fn(() => 'blob:clip');
  URL.revokeObjectURL = vi.fn();
  vi.stubGlobal(
    'MediaRecorder',
    class {
      static isTypeSupported() {
        return true;
      }
      state = 'inactive';
      ondataavailable?: (e: unknown) => void;
      onstop?: () => void;
      start() {
        this.state = 'recording';
      }
      stop() {
        this.state = 'inactive';
        this.ondataavailable?.({ data: new Blob(['video']) });
        this.onstop?.();
      }
    },
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
// Steps of 100 ms, so every camera sample is rendered as it is in a browser.
const wait = async (ms = 0) => {
  for (let t = 0; t <= ms; t += 100)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(t ? 100 : 0);
    });
};
const click = async (name: string | RegExp) => {
  fireEvent.click(screen.getByRole('button', { name }));
  await wait();
};
async function enter() {
  render(<InterviewRoom id="c" token="t" />);
  await wait();
  fireEvent.click(screen.getByRole('checkbox'));
  await click(/Bật camera/);
}

it('keeps the intro video when there is no interview or no such API', async () => {
  server.mockResolvedValue(json({ interview: null }));
  const view = render(<InterviewRoom id="c" token="t" />);
  await wait();
  expect(screen.getByText('Video giới thiệu cũ')).toBeInTheDocument();
  view.unmount();
  server.mockResolvedValue(json({}, 404));
  render(<InterviewRoom id="c" token="t" />);
  await wait();
  expect(screen.getByText('Video giới thiệu cũ')).toBeInTheDocument();
});

it('explains what is sent and needs consent before the camera opens', async () => {
  server.mockResolvedValue(json(interview(question(1), question(2))));
  render(<InterviewRoom id="c" token="t" />);
  await wait();
  expect(screen.getByText(/2 câu hỏi/)).toBeInTheDocument();
  expect(screen.getByText(/09:30:00/)).toBeInTheDocument();
  expect(screen.getByText(/Dữ liệu được gửi/)).toBeInTheDocument();
  expect(screen.getByText(/Người xem/)).toBeInTheDocument();
  expect(screen.queryByText(/Nội dung câu 1/)).toBeNull();
  expect(screen.getByRole('button', { name: /Bật camera/ })).toBeDisabled();
});

it('does not continue until the microphone is heard', async () => {
  mic.heard = false;
  server.mockResolvedValue(json(interview(question(1))));
  await enter();
  expect(screen.getByRole('button', { name: 'Tiếp tục' })).toBeDisabled();
});

it('records after 30 s of preparation, stops at the limit and sends the answer', async () => {
  let sent = false;
  server.mockImplementation(async (url, init) => {
    if (url.endsWith('/takes')) return json({ takesUsed: 1 }, 201);
    if (init?.method === 'POST') {
      sent = true;
      return json({ success: true, completed: false }, 201);
    }
    return json(interview(question(1, { submitted: sent }), question(2)));
  });
  await enter();
  await click('Tiếp tục');
  await click('Xem câu hỏi');
  expect(screen.getByText('Nội dung câu 1?')).toBeInTheDocument();
  await wait(29000);
  expect(posts()).toEqual([]);
  await wait(1500);
  expect(posts()).toEqual(['/interview/answers/q1/takes']);
  expect(screen.getByText(/Đang quay/)).toBeInTheDocument();
  await wait(90500);
  await click('Gửi câu trả lời');
  expect(posts()).toEqual([
    '/interview/answers/q1/takes',
    '/interview/answers/q1',
  ]);
  const upload = server.mock.calls.find(([url]) => url.endsWith('/q1'))![1]!;
  expect(upload.headers).toMatchObject({ 'X-Tracking-Token': 't' });
  expect(JSON.parse(String((upload.body as FormData).get('metrics')))).toMatchObject(
    { consent: true, blink: true },
  );
  expect(screen.getByText('Câu 2/2')).toBeInTheDocument();
});

it('allows an early start and only the retakes that are left', async () => {
  let takes = 0;
  server.mockImplementation(async (url) =>
    url.endsWith('/takes')
      ? json({ takesUsed: ++takes }, 201)
      : json(interview(question(1))),
  );
  await enter();
  await click('Tiếp tục');
  for (const again of [true, false]) {
    await click('Xem câu hỏi');
    await click('Trả lời ngay');
    await wait(4000);
    await click('Dừng và xem lại');
    const retake = screen.queryByRole('button', { name: /Quay lại câu này/ });
    if (again) await click(/còn 1 lần/);
    else expect(retake).toBeNull();
  }
  expect(takes).toBe(2);
});

it('resumes at the first unsent question', async () => {
  server.mockResolvedValue(
    json(interview(question(1, { submitted: true, takesUsed: 1 }), question(2))),
  );
  await enter();
  await click('Tiếp tục');
  expect(screen.getByText('Câu 2/2')).toBeInTheDocument();
});

it('keeps the recording when the network drops, and trusts the server after a lost reply', async () => {
  let attempt = 0;
  server.mockImplementation(async (url, init) => {
    if (url.endsWith('/takes')) return json({ takesUsed: 1 }, 201);
    if (init?.method === 'POST') {
      if (++attempt === 1) throw new TypeError('offline');
      return json({ message: 'Câu này đã được gửi.' }, 409);
    }
    return json(interview(question(1, { submitted: attempt > 1 }), question(2)));
  });
  await enter();
  await click('Tiếp tục');
  await click('Xem câu hỏi');
  await click('Trả lời ngay');
  await wait(4000);
  await click('Dừng và xem lại');
  await click('Gửi câu trả lời');
  expect(screen.getByRole('alert')).toHaveTextContent('Mất kết nối');
  await click('Gửi lại');
  expect(screen.getByText('Câu 2/2')).toBeInTheDocument();
});

it('lets a candidate without a camera ask for another format', async () => {
  server.mockImplementation(async (_url, init) =>
    init?.method === 'POST'
      ? json({ success: true }, 201)
      : json(interview(question(1))),
  );
  render(<InterviewRoom id="c" token="t" />);
  await wait();
  fireEvent.change(screen.getByLabelText('Bạn muốn'), {
    target: { value: 'TEXT' },
  });
  fireEvent.click(screen.getByText('Gửi yêu cầu'));
  await wait();
  expect(posts()).toEqual(['/interview/alternative']);
  const body = server.mock.calls.find(([, i]) => i?.method === 'POST')![1]!.body;
  expect(JSON.parse(String(body))).toEqual({ preference: 'TEXT', note: '' });
});

it('confirms a completed interview', async () => {
  const done = interview();
  server.mockResolvedValue(
    json({ interview: { ...done.interview, status: 'SUBMITTED' } }),
  );
  render(<InterviewRoom id="c" token="t" />);
  await wait();
  expect(screen.getByText(/đã gửi đủ câu trả lời/)).toBeInTheDocument();
});

it('separates silence from speech and keeps long clips under 16 MiB', () => {
  expect(loudness(new Float32Array(100))).toBe(0);
  expect(loudness(new Float32Array(100).fill(0.003))).toBeLessThan(AUDIBLE);
  expect(loudness(new Float32Array(100).fill(0.1))).toBeGreaterThan(AUDIBLE);
  expect(videoBitrate(60)).toBe(1100000);
  for (const s of [90, 180])
    expect(((videoBitrate(s) + 96000) * s) / 8).toBeLessThan(14 * 1024 ** 2);
});
