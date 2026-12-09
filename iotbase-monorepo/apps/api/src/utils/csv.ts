/** 解析 CSV 文本（支持引号、转义引号、逗号、CRLF，自动去除 BOM） */
export function parseCsv(text: string): string[][] {
  const input = text.replace(/^﻿/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let index = 0; index < input.length; index += 1) {
    const char = input[index]!;
    if (inQuotes) {
      if (char === '"') {
        if (input[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += char;
      }
      continue;
    }
    if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      row.push(cell);
      cell = '';
    } else if (char === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (char !== '\r') {
      cell += char;
    }
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  // 丢弃完全空白的行
  return rows.filter((line) => line.some((value) => value.trim() !== ''));
}

/** 构建 CSV 文本：处理引号/逗号/换行，带 BOM 便于 Excel 打开 */
export function toCsv(rows: Array<Array<string | number | null | undefined>>): string {
  const escapeCell = (cell: string | number | null | undefined): string => {
    const value = cell === null || cell === undefined ? '' : String(cell);
    if (/[",\r\n]/.test(value)) {
      return `"${value.replace(/"/g, '""')}"`;
    }
    return value;
  };
  return '﻿' + rows.map((row) => row.map(escapeCell).join(',')).join('\r\n');
}
