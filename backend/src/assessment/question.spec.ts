import { readFileSync } from 'node:fs';
import { alike } from './question-bank.service.js';
import { readQuestionFile } from './question-file.js';
import { checkQuestion, keyOf } from './question.js';

const good = {
  text: 'Lệnh SQL nào dùng để đọc dữ liệu?',
  options: ['SELECT', 'INSERT', 'DELETE'],
  correct: 0,
  skill: 'postgres',
  difficulty: 'EASY',
};
const errorOf = (change: object) =>
  (checkQuestion({ ...good, ...change }) as { error?: string }).error;

describe('question rules', () => {
  it('accepts a good question and normalises its skill', () => {
    expect(checkQuestion(good)).toEqual({
      question: { ...good, skill: 'PostgreSQL' },
    });
  });
  it.each([
    [{ text: 'Ngắn' }],
    [{ options: ['Một'] }],
    [{ options: ['1', '2', '3', '4', '5', '6', '7'] }],
    [{ options: ['SELECT', '', 'DELETE'] }],
    [{ options: ['SELECT', 'SELECT.'] }],
    [{ options: ['SELECT', 'INSERT', 'Cả A và B'] }],
    [{ options: ['SELECT', 'INSERT', 'Tất cả đáp án trên'] }],
    [{ options: ['2', '4', '3', 'A và B đều đúng'] }],
    [{ options: ['2', '4', '3', 'Chỉ A và C.'] }],
    [{ options: ['2', '4', '3', 'A, B và C'] }],
    [{ options: ['2', '4', '3', 'a and b are correct'] }],
    [{ options: ['2', '4', '3', 'A & B'] }],
    [{ options: ['2', '4', '3', 'Only A and C'] }],
    [{ correct: 3 }],
    [{ correct: -1 }],
    [{ correct: 0.5 }],
    [{ skill: ' ' }],
    [{ difficulty: 'SUPER' }],
  ])('rejects %j', (change) => {
    expect(errorOf(change)).toBeTruthy();
  });
  it('keeps options that differ only by case, and ordinary words', () => {
    expect(errorOf({ options: ['String', 'string'] })).toBeUndefined();
    expect(
      errorOf({ options: ['Không có lỗi nào', 'Tất cả các dòng được xóa'] }),
    ).toBeUndefined();
    expect(
      errorOf({
        options: ['C và C++', 'a && b', 'A và mọi lớp con', 'B-tree và hash'],
      }),
    ).toBeUndefined();
    expect(
      errorOf({ options: ['a & b', 'a | b', 'a and b', 'A AND B'] }),
    ).toBeUndefined();
  });
  it('treats spacing, case and final punctuation as the same question', () => {
    expect(keyOf('Docker  là gì ?')).toBe(keyOf('docker là gì'));
    expect(keyOf('Trong JS a?.b trả về gì?')).not.toBe(
      keyOf('Trong JS a.b trả về gì?'),
    );
    expect(
      alike(
        'React dùng cú pháp nào để tạo component?',
        'React dùng cú pháp nào để tạo component mới?',
      ),
    ).toBe(true);
    expect(alike(good.text, 'Docker image được lưu ở đâu?')).toBe(false);
  });
});

describe('question file', () => {
  const head =
    'Câu hỏi;Lựa chọn A;Lựa chọn B;Lựa chọn C;Đáp án đúng;Kỹ năng;Độ khó\r\n';
  it('reports each bad row with its line in the file', async () => {
    const rows = await readQuestionFile(
      Buffer.from(
        '\ufeff' +
          head +
          'Lệnh nào đọc dữ liệu?;SELECT;INSERT;;a;SQL;Dễ\r\n' +
          ';;;;;;\r\n' +
          'Lệnh nào xóa dữ liệu?;SELECT;DELETE;;D;SQL;\r\n' +
          'Lệnh nào đọc dữ liệu ?;SELECT;INSERT;;A;SQL;Khó\r\n' +
          '"Đoạn sau; in gì ra màn hình?";1;2;3;C;SQL;rất khó\r\n' +
          '"Đoạn sau; in gì ra?";1;2;3;C;SQL;KHÓ\r\n',
      ),
    );
    expect(rows.map((r) => [r.row, r.error ?? 'ok'])).toEqual([
      [2, 'ok'],
      [4, expect.stringContaining('Đáp án đúng')],
      [5, 'Trùng câu hỏi ở dòng 2.'],
      [6, expect.stringContaining('Độ khó')],
      [7, 'ok'],
    ]);
    expect(rows[4]).toMatchObject({
      question: { correct: 2, difficulty: 'HARD', options: ['1', '2', '3'] },
    });
  });
  it('keeps an explanation when the file has that column', async () => {
    const [row] = await readQuestionFile(
      Buffer.from(
        head.replace('\r\n', ';Giải thích\r\n') +
          'Lệnh nào đọc dữ liệu?;SELECT;INSERT;;A;SQL;Dễ;SELECT đọc bảng.\r\n',
      ),
    );
    expect(row).toMatchObject({
      question: { explanation: 'SELECT đọc bảng.' },
    });
  });
  it('keeps the indentation of code', async () => {
    const code =
      'Đoạn mã sau in gì?\n\ndef f(x):\n    if x:\n        return 1\n    return 2';
    const cell = (s: string) => `"${s}"`;
    const [row] = await readQuestionFile(
      Buffer.from(
        head +
          [
            cell(code.replaceAll('\n', '  \r\n')),
            cell('  if x:\n      return 1'),
            cell('if x:\n\treturn 1\n'),
            cell('if x:\nreturn 1'),
            'A;Python;Dễ\r\n',
          ].join(';'),
      ),
    );
    // The second option only differs from the first by a tab for its spaces.
    expect(row).toMatchObject({ error: 'Có hai lựa chọn giống nhau.' });
    const cleaned = checkQuestion({
      ...good,
      text: '\n' + code.replaceAll('\n', '  \r\n') + '\n',
      options: ['  if x:\n      return 1', 'if x:\nreturn 1', '      x'],
      explanation: 'Vì:\n\tthụt lề',
    });
    expect(cleaned).toMatchObject({
      question: {
        text: code,
        options: ['if x:\n    return 1', 'if x:\nreturn 1', 'x'],
        explanation: 'Vì:\n    thụt lề',
      },
    });
  });
  it('refuses other files, missing columns and too many rows', async () => {
    for (const bad of [
      Buffer.from([0xff, 0xd8, 0xff, 0x00]),
      Buffer.from('PK\u0003\u0004 not a workbook'),
      Buffer.from('a;b\n1;2'),
      Buffer.from(head),
      Buffer.from(head + 'x;a;b;;A;SQL;\n'.repeat(501)),
    ])
      await expect(readQuestionFile(bad)).rejects.toMatchObject({
        status: 400,
      });
  });
  it('knows the columns of the template HR downloads', async () => {
    const template = readFileSync(
      new URL(
        '../../../frontend/public/mau-cau-hoi-trac-nghiem.xlsx',
        import.meta.url,
      ),
    );
    await expect(readQuestionFile(template)).rejects.toThrow(
      'Tệp chưa có câu hỏi nào.',
    );
  });
});
