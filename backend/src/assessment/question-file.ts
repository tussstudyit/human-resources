import { BadRequestException } from '@nestjs/common';
import { parse } from 'csv-parse/sync';
import { readSheet } from 'read-excel-file/node';
import { checkQuestion, keyOf, type QuestionInput } from './question.js';

export type FileRow = { row: number; text: string } & (
  { question: QuestionInput; error?: undefined } | { error: string }
);
const MAX_ROWS = 500;
const LETTERS = 'ABCDEF';
const plain = (value: unknown) =>
  String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
const levels: Record<string, string> = {
  '': 'MEDIUM',
  de: 'EASY',
  easy: 'EASY',
  'trung binh': 'MEDIUM',
  medium: 'MEDIUM',
  kho: 'HARD',
  hard: 'HARD',
};

/** Reads the template's columns from an Excel or CSV file, in any column order. */
export async function readQuestionFile(buffer: Buffer): Promise<FileRow[]> {
  const rows = await cells(buffer);
  const head = (rows[0] ?? []).map(plain);
  const find = (test: (name: string) => boolean) => head.findIndex(test);
  const columns = {
    text: find((h) => h.startsWith('cau hoi')),
    correct: find((h) => h.startsWith('dap an')),
    skill: find((h) => h.startsWith('ky nang')),
    difficulty: find((h) => h.startsWith('do kho')),
    explanation: find((h) => h.startsWith('giai thich')),
    options: [...LETTERS].map((l) =>
      find((h) => h === 'lua chon ' + l.toLowerCase()),
    ),
  };
  if (
    [columns.text, columns.correct, columns.skill].includes(-1) ||
    columns.options.slice(0, 2).includes(-1)
  )
    throw new BadRequestException(
      'Dòng đầu cần có các cột: Câu hỏi, Lựa chọn A, Lựa chọn B, Đáp án đúng, Kỹ năng. Hãy dùng tệp mẫu.',
    );
  if (rows.length > MAX_ROWS + 1)
    throw new BadRequestException(`Mỗi tệp tối đa ${MAX_ROWS} câu hỏi.`);
  const seen = new Map<string, number>();
  const result: FileRow[] = [];
  rows.forEach((cell, index) => {
    if (!index || cell.every((c) => !String(c ?? '').trim())) return;
    const at = (column: number) => (column < 0 ? '' : (cell[column] ?? ''));
    const row = index + 1;
    const text = String(at(columns.text)).trim().slice(0, 200);
    const options = columns.options.map((c) => String(at(c)));
    while (options.length && !options.at(-1)?.trim()) options.pop();
    const letter = String(at(columns.correct)).trim().toUpperCase();
    const checked = checkQuestion({
      text: at(columns.text),
      options,
      correct: letter.length === 1 ? LETTERS.indexOf(letter) : -1,
      skill: at(columns.skill),
      difficulty: levels[plain(at(columns.difficulty))],
      explanation: at(columns.explanation),
    });
    if (checked.error !== undefined)
      return result.push({ row, text, error: checked.error });
    const key = keyOf(checked.question.text);
    const first = seen.get(key);
    if (first)
      return result.push({
        row,
        text,
        error: `Trùng câu hỏi ở dòng ${first}.`,
      });
    seen.set(key, row);
    result.push({ row, text, question: checked.question });
  });
  if (!result.length) throw new BadRequestException('Tệp chưa có câu hỏi nào.');
  return result;
}

async function cells(buffer: Buffer): Promise<unknown[][]> {
  try {
    if (buffer.subarray(0, 4).equals(Buffer.from('PK\u0003\u0004')))
      return await readSheet(buffer, { trim: false });
    // Excel saves Vietnamese CSV with ; as the separator.
    const text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    const first = text.slice(0, text.search(/\r?\n|$/));
    return parse(text, {
      bom: true,
      record_delimiter: ['\r\n', '\n', '\r'],
      delimiter: first.includes(';') ? ';' : ',',
      relax_column_count: true,
      skip_empty_lines: false,
    });
  } catch {
    throw new BadRequestException(
      'Không đọc được tệp. Cần tệp Excel (.xlsx) hoặc CSV lưu dạng UTF-8.',
    );
  }
}
