import { drawPaper, scoreOf, testWindow } from './paper.js';

describe('test window', () => {
  it.each([
    // 23:59 and 00:01 in Vietnam fall on different days, whatever UTC says.
    [
      '2026-12-25T16:59:00Z',
      '2026-12-25T17:00:00.000Z',
      '2026-12-28T16:59:59.999Z',
    ],
    [
      '2026-12-25T17:01:00Z',
      '2026-12-26T17:00:00.000Z',
      '2026-12-29T16:59:59.999Z',
    ],
    [
      '2026-12-31T03:00:00Z',
      '2026-12-31T17:00:00.000Z',
      '2027-01-03T16:59:59.999Z',
    ],
  ])('counts Vietnamese days for %s', (applied, opens, closes) => {
    const { opensAt, closesAt } = testWindow(new Date(applied), 1, 3);
    expect(opensAt.toISOString()).toBe(opens);
    expect(closesAt.toISOString()).toBe(closes);
  });
});

describe('paper', () => {
  const bank = Array.from({ length: 30 }, (_, i) => ({
    id: 'q' + i,
    text: 'Câu ' + i,
    options: ['đúng', 'sai 1', 'sai 2', 'sai 3'],
    correct: 0,
    skill: i < 24 ? 'React' : 'Docker',
    difficulty: 'EASY',
  }));
  it('shares questions between skills, never repeats one and keeps the key', () => {
    const paper = drawPaper(bank, 10)!;
    expect(new Set(paper.map((q) => q.id)).size).toBe(10);
    expect(paper.filter((q) => q.skill === 'Docker')).toHaveLength(5);
    for (const q of paper) {
      expect(q.options[q.correct]).toBe('đúng');
      expect([...q.options].sort()).toEqual([...bank[0].options].sort());
    }
  });
  it('fills up from the larger skill and refuses a short bank', () => {
    expect(drawPaper(bank, 20)).toHaveLength(20);
    expect(drawPaper(bank, 31)).toBeNull();
  });
  it('mixes the order and the place of the right answer', () => {
    const papers = Array.from({ length: 40 }, () => drawPaper(bank, 20)!);
    expect(new Set(papers.map((p) => p.map((q) => q.id).join())).size).toBe(40);
    expect(new Set(papers.flat().map((q) => q.correct)).size).toBe(4);
  });
  it('counts only right answers', () => {
    const paper = drawPaper(bank, 3)!;
    expect(
      scoreOf(paper, [
        { position: 0, choice: paper[0].correct },
        { position: 1, choice: (paper[1].correct + 1) % 4 },
        { position: 2, choice: null },
        { position: 9, choice: 0 },
      ]),
    ).toBe(1);
  });
});
