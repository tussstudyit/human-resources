import { describe, it, expect, vi } from 'vitest';
import {
  inspect,
  advance,
  add,
  emptyStats,
  percent,
  outline,
  blockTelemetry,
} from '../vision';
import { questions } from '../admin/InterviewReview';
const s = {
  count: 1,
  light: true,
  blink: 0.05,
  x: 0.5,
  y: 0.5,
  center: true,
  forward: true,
};
describe('Vision', () => {
  it('requires open, closed, open', () => {
    expect([s, { ...s, blink: 0.7 }, s].reduce(advance, 0)).toBe(3);
    expect([s, s, s].reduce(advance, 0)).toBe(1);
  });
  it('resets on darkness or another person', () => {
    expect(advance(3, { ...s, count: 2 })).toBe(0);
    expect(advance(2, { ...s, light: false })).toBe(0);
  });
  it('counts all samples including missing and multiple', () => {
    const stats = emptyStats();
    add(stats, s, s);
    add(stats, inspect([], 100, 0));
    add(stats, inspect([[], []], 120, 0));
    expect(stats).toEqual({
      samples: 3,
      forward: 1,
      stable: 1,
      absent: 1,
      multiple: 1,
    });
    expect(percent(1, 3)).toBe('33%');
  });
  it('does not promote a RAG error to an interview question', () => {
    expect(questions('Không có tài liệu.')).toEqual([]);
    expect(questions('1. Bạn đã làm gì?\n2. Bạn đã làm gì?')).toEqual([
      'Bạn đã làm gì?',
    ]);
  });
  it('keeps questions that carry a citation, bold text or share one line', () => {
    expect(
      questions(
        '1. **Bạn tối ưu SQL ra sao?** [Nguồn: KB-RECRUIT-01]\nCâu 2: "Bạn đo kết quả thế nào?"\n3. Bạn triển khai ở đâu? 4) Ai duyệt thay đổi đó?',
      ),
    ).toEqual([
      'Bạn tối ưu SQL ra sao?',
      'Bạn đo kết quả thế nào?',
      'Bạn triển khai ở đâu?',
      'Ai duyệt thay đổi đó?',
    ]);
  });
  it('frames a face from its landmarks', () => {
    const box = outline([
      { x: 0.25, y: 0.5 },
      { x: 0.75, y: 0.25 },
    ]);
    expect(box).toEqual({ x: 0.25, y: 0.25, width: 0.5, height: 0.25 });
  });
  it('refuses MediaPipe metrics and lets other requests through', async () => {
    const original = window.fetch;
    const spy = vi.fn().mockResolvedValue('ok');
    window.fetch = spy;
    try {
      blockTelemetry();
      await expect(
        window.fetch('https://odml.pa.googleapis.com/v1/log'),
      ).rejects.toThrow('disabled');
      expect(spy).not.toHaveBeenCalled();
      await expect(
        window.fetch('/interview/face_landmarker.task'),
      ).resolves.toBe('ok');
    } finally {
      window.fetch = original;
    }
  });
});
