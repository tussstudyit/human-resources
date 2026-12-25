import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import VideoIntroRecorder from '../VideoIntroRecorder';
import InterviewReview from '../admin/InterviewReview';
import { api } from '@/lib/api';
vi.mock('@/lib/api', () => ({ api: { get: vi.fn(), post: vi.fn() } }));
vi.mock('@/lib/api/recruitment', () => ({
  getEvaluationHistory: async () => [
    { report: { missingRequirements: ['SQL'] } },
  ],
}));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
it('requires an initial check and waits 30 seconds, then stops at 60', () => {
  vi.useFakeTimers();
  const stop = vi.fn();
  vi.stubGlobal(
    'MediaRecorder',
    class {
      static isTypeSupported() {
        return true;
      }
      state = 'inactive';
      start() {
        this.state = 'recording';
      }
      stop() {
        this.state = 'inactive';
        stop();
      }
    },
  );
  const props = { stream: {} as MediaStream, done: vi.fn(), close: vi.fn() };
  const view = render(<VideoIntroRecorder {...props} ready={false} />);
  expect(screen.getByText(/Bắt đầu quay/)).toBeDisabled();
  view.rerender(<VideoIntroRecorder {...props} ready />);
  fireEvent.click(screen.getByText(/Bắt đầu quay/));
  act(() => vi.advanceTimersByTime(29900));
  expect(screen.getByText('Dừng và xem lại')).toBeDisabled();
  act(() => vi.advanceTimersByTime(100));
  expect(screen.getByText('Dừng và xem lại')).toBeEnabled();
  act(() => vi.advanceTimersByTime(30000));
  expect(stop).toHaveBeenCalledTimes(1);
  expect(props.done).not.toHaveBeenCalled();
});
it('uses missing requirements to request 3 questions without attaching the recording', async () => {
  vi.mocked(api.get).mockResolvedValue({ data: [] });
  vi.mocked(api.post).mockResolvedValue({
    data: {
      answer:
        'Bạn chọn chỉ mục nào?\nBạn đo thời gian ra sao?\nKhi nào cần khóa dòng?',
    },
  });
  render(<InterviewReview id="candidate-test" />);
  fireEvent.click(await screen.findByText('Gợi ý câu hỏi từ CV'));
  expect(await screen.findAllByRole('listitem')).toHaveLength(3);
  expect(api.post).toHaveBeenCalledWith(
    '/ai/chat',
    { question: expect.stringContaining('SQL') },
    expect.anything(),
  );
});
